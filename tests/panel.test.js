// Panelni soxta yordamchi dastur va soxta ONLYOFFICE bilan Chromium'da sinaydi.
// Rasmlar kerak bo'lsa: node tests/panel.test.js docs/images
const { chromium } = require("playwright"), assert = require("assert"), http = require("http"), path = require("path");
const shots = process.argv[2];
const wait = ms => new Promise(r => setTimeout(r, ms));
const h = { engine: "downloading", state: "idle", speech: false, chat: "ok", stop: "ok", token: "kod", gate: null, asked: [], calls: [] };
const sse = d => "data: " + JSON.stringify({ choices: [{ delta: d }] }) + "\n\n";

const server = http.createServer(async (q, r) => {
	const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "X-Ovoz-Token, X-Ovoz-Base, X-Ovoz-Stt, Authorization, Content-Type", "access-control-expose-headers": "X-Ovoz-Upstream" };
	const json = (s, o, extra) => { r.writeHead(s, { ...cors, "content-type": "application/json", ...extra }); r.end(JSON.stringify(o)); };
	if (q.method === "OPTIONS") { r.writeHead(204, cors); return r.end(); }
	if (q.headers["x-ovoz-token"] !== h.token) return json(401, { error: "unauthorized" });
	let body = ""; for await (const c of q) body += c;
	const url = q.url, up = { "x-ovoz-upstream": "1" };
	if (url !== "/status") h.calls.push([url, q.headers, body]);
	if (url === "/status") return json(200, { state: h.state, engine: h.engine, modelDone: 230e6, modelTotal: 539e6, seconds: 42, level: 0.1, done: 1, total: 3, autostart: false });
	if (url === "/start") { h.state = "recording"; return json(200, {}); }
	if (url === "/cancel") { h.state = "idle"; return json(200, {}); }
	if (url.startsWith("/autostart")) return json(200, { autostart: true });
	if (url === "/stop") {
		h.state = "transcribing"; if (h.gate) await h.gate.stt; h.state = "idle";
		return h.stop === "ok" ? json(200, { text: q.headers["x-ovoz-stt"] ? "server matni" : "bizga ombor hisobi kerak hozir hammasini qo'lda yozamiz" }) : json(422, { error: h.stop });
	}
	if (url === "/llm/models") return h.chat === 401 ? json(401, {}, up) : json(200, { data: ["fast", "smart", "uz-stt", "uz-tts"].map(id => ({ id })) }, up);
	if (url.startsWith("/llm/audio/")) {
		if (!h.speech) return json(404, {}, up);
		if (body === "{}") return json(422, {}, up);
		r.writeHead(200, { ...cors, ...up, "content-type": "audio/mpeg" }); return r.end("x");
	}
	if (url === "/llm/chat/completions") {
		if (h.chat === "down") return json(502, { error: "llm_unreachable" });
		if (typeof h.chat === "number") return json(h.chat, {}, up);
		const b = JSON.parse(body); h.asked.push(b);
		if (h.chat === "notemp" && "temperature" in b) return json(400, {}, up);
		r.writeHead(200, { ...cors, ...up, "content-type": "text/event-stream" });
		r.write(sse({ reasoning_content: "Foydalanuvchi ombor hisobi haqida gapiryapti. Hozir hisob qo'lda yuritiladi, demak kontekst shu." }));
		if (h.gate) await h.gate.think;
		r.write(sse({ content: "## Kontekst\nOmbor hisobi hozir qo'lda yuritiladi.\n\n" }));
		if (h.gate) await h.gate.write;
		return r.end(sse({ content: "## Talablar\n- **Qoldiq** har kuni yangilansin\n- Oylik hisobot" }) + "data: [DONE]\n\n");
	}
	json(404, { error: "not_found" });
});

(async () => {
	await new Promise((ok, no) => server.on("error", no).listen(47820, "127.0.0.1", ok));
	const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 320, height: 760 }, deviceScaleFactor: 2 });
	const errs = []; p.on("pageerror", e => errs.push(e.message));
	await p.route("**/scripts/pairing.js", r => r.fulfill({ contentType: "text/javascript", body: 'window.OVOZ_PAIRING="kod"' }));
	await p.route("**/vendor/plugins*.js", r => r.fulfill({ contentType: "text/javascript", body: "window.pasted=[];window.Asc={plugin:{info:{editorType:'word'},onThemeChangedBase(){},executeMethod(n,a,cb){if(n==='GetSelectedText')return cb('BELGI');pasted.push([n,a[0]]);cb&&cb()}}};window.addEventListener('load',()=>Asc.plugin.init())" }));
	await p.goto("file://" + path.resolve(__dirname, "../plugin/index.html"));
	const shot = n => shots && p.screenshot({ path: `${shots}/${n}.png` });
	const text = s => p.textContent(s), has = (s, t) => p.waitForFunction(([s, t]) => document.querySelector(s).textContent.includes(t), [s, t]);
	const steps = () => p.$$eval("#steps li", l => l.map(x => x.className + ":" + x.children[1].textContent));

	// birinchi ochilish
	await has("#setupText", "230 / 539 MB"); await shot("download");
	h.engine = "ready"; await has("#setupTitle", "Bitta qadam qoldi");

	// sozlash
	await p.click("#btnSettings");
	assert(await p.isHidden("#tokenBox"), "ulanish kodi so'ralmaydi");
	await p.selectOption("#service", "ollama"); assert(await p.isHidden("#keyBox")); assert.strictEqual(await p.inputValue("#baseUrl"), "http://localhost:11434/v1");
	await p.selectOption("#service", "own"); await p.fill("#baseUrl", "https://server.uz"); await p.fill("#apiKey", "token");
	h.chat = 401; await p.click("#btnSave"); await has("#checkModel", "tokenni qabul qilmadi"); h.chat = "ok";
	await p.click("#btnSave"); await has("#checkModel", "«fast» modeli ulandi");
	assert.strictEqual(await p.inputValue("#baseUrl"), "https://server.uz/v1");
	assert.deepStrictEqual(await p.$$eval("#model option", o => o.map(x => x.value)), ["fast", "smart"]);
	assert(await p.$eval("#sttModel option[value=uz-stt]", o => o.disabled));
	await p.evaluate(() => scrollTo(0, 0)); await shot("settings");
	await p.click("#btnBack"); await p.waitForSelector("#setup", { state: "hidden", timeout: 8000 });

	// to'liq yo'l, har bosqich ko'rinadi
	const gate = h.gate = {}, open = {}; for (const k of ["stt", "think", "write"]) gate[k] = new Promise(r => open[k] = r);
	await p.check("#useSelection");
	await p.click("#btnRec"); await has("#recText", "0:42"); await shot("recording");
	await p.click("#btnRec"); await has("#steps", "(2/3 qism)");
	assert.deepStrictEqual((await steps()).map(x => x.split(":")[0]), ["active", "wait", "wait"]);
	open.stt(); await has("#steps", "Model o'ylamoqda"); await p.click("#thoughtBox summary"); await has("#thought", "ombor hisobi"); await wait(1100); await shot("thinking");
	assert(await p.isDisabled("#btnRec"), "model ishlayotganda yozib bo'lmaydi");
	open.think(); await has("#steps", "Matn yozilmoqda"); await has("#result", "qo'lda"); assert(await p.isDisabled("#btnInsert"));
	open.write(); await has("#steps", "Matn yozildi"); await p.waitForSelector("#btnInsert:enabled"); h.gate = null;
	assert.deepStrictEqual(await steps(), ["done:Nutq matnga aylantirildi", "done:Model tahlil qildi", "done:Matn yozildi"]);
	await p.click("#thoughtBox summary"); await p.setViewportSize({ width: 320, height: 800 }); await shot("result");
	const asked = h.asked[0].messages[1].content; assert(asked.includes("BELGI") && asked.includes("ombor hisobi"));
	await p.click("#btnInsert"); const [fn, html] = await p.evaluate(() => pasted[0]);
	assert.strictEqual(fn, "PasteHtml"); assert(html.includes("<li><b>Qoldiq</b> har kuni yangilansin</li>"));

	// xatolar
	const rewrite = async (chat, msg) => { h.chat = chat; await p.click("#btnWrite"); await has("#error", msg); assert((await steps())[0].startsWith("failed")); await p.waitForSelector("#btnWrite:enabled"); };
	await rewrite(401, "token"); await rewrite("down", "ulanib bo'lmadi"); await rewrite(429, "chegarasi");
	h.chat = "notemp"; await p.click("#btnWrite"); await has("#steps", "Matn yozildi"); assert(!("temperature" in h.asked.at(-1)));
	h.chat = "ok"; h.stop = "silent"; await p.click("#btnRec"); await p.waitForSelector("#btnCancel:visible"); await p.click("#btnRec"); await has("#error", "eshitilmadi"); assert.match((await steps())[0], /^failed/);
	h.stop = "ok"; await p.click("#btnRec"); await p.click("#btnCancel"); await wait(200); assert(h.calls.some(c => c[0] === "/cancel"));
	h.gate = { think: new Promise(() => { }) }; await p.click("#btnWrite"); await has("#steps", "o'ylamoqda"); await p.click("#btnWrite"); await p.waitForSelector("#btnRec:enabled"); assert(await p.isHidden("#error")); h.gate = null;

	// serverdagi STT va TTS
	h.speech = true; await p.click("#btnSettings"); await p.click("#btnSave"); await p.waitForFunction(() => !sttModel.querySelector("[value=uz-stt]").disabled);
	await p.selectOption("#sttModel", "uz-stt"); await p.selectOption("#ttsModel", "uz-tts"); await p.click("#btnSave"); await has("#checkModel", "ulandi"); await p.click("#btnBack");
	await p.click("#btnRec"); await p.waitForSelector("#btnCancel:visible"); await p.click("#btnRec"); await has("#steps", "Matn yozildi");
	const stop = h.calls.filter(c => c[0] === "/stop").at(-1)[1]; assert.strictEqual(stop["x-ovoz-stt"], "uz-stt"); assert.strictEqual(stop["x-ovoz-base"], "https://server.uz/v1");
	await p.click("#btnSpeak"); await p.waitForFunction(() => !btnSpeak.disabled); assert(h.calls.some(c => c[0] === "/llm/audio/speech" && c[2].includes("uz-tts")));

	// xizmat almashsa, eski token yangi xizmatga ketmaydi
	await p.click("#btnSettings"); await p.selectOption("#service", "openai"); assert.strictEqual(await p.inputValue("#apiKey"), ""); await p.click("#btnBack");
	h.token = "yangi"; await has("#setupText", "qayta oching"); 
	server.closeAllConnections(); server.close(); await has("#setupTitle", "Dastur ochiq emas");
	assert.deepStrictEqual(errs, []); await b.close(); console.log("panel: ok");
})().catch(e => { console.error(e); process.exit(1); });
