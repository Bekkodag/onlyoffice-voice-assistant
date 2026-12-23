/*
 * Ovozli yordamchi: panel. Ovozni Mac'dagi yordamchi dastur yozadi, bu yerda matn tahlil qilinib hujjatga qo'yiladi.
 */
(function (window) {
	"use strict";

	var HELPER = "http://127.0.0.1:47820";
	var KEY = "ovozli-yordamchi:v1";
	var DEFAULTS = { helperToken: "", baseUrl: "", apiKey: "", model: "", sttModel: "", ttsModel: "", ttsVoice: "", modelIds: [], speech: {}, mode: "brief", autoWrite: true, useSelection: false };
	var FIELDS = ["helperToken", "baseUrl", "apiKey", "model", "sttModel", "ttsModel", "ttsVoice"];

	var Core = window.OvozCore;
	var cfg, state = "idle", poll = null, output = "", writing = null, player = null;
	var $ = function (id) { return document.getElementById(id); };

	function load() {
		var saved = {};
		try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { }
		saved = Object.assign({}, DEFAULTS, saved);
		saved.baseUrl = Core.normalizeBaseUrl(saved.baseUrl);
		if (window.OVOZ_PAIRING) saved.helperToken = window.OVOZ_PAIRING;
		return saved;
	}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { } }

	function showError(text) { $("error").textContent = text || ""; $("error").hidden = !text; }

	function configured() { return !!cfg.baseUrl && !!cfg.model && (!!cfg.apiKey || !!Core.serviceOf(cfg.baseUrl).noKey); }

	// ---------------- Yordamchi dastur ----------------
	var OFFLINE = "«Ovoz yordamchisi» dasturi ochiq emas. Uni kompyuteringizdagi dasturlar ro'yxatidan oching.";
	var HELPER_ERRORS = {
		unauthorized: "Panel eski ulanish kodini ishlatyapti. ONLYOFFICE'ni yopib, qayta oching.",
		mic_denied: "Mikrofonga ruxsat yo'q. System Settings → Privacy & Security → Microphone bo'limida «Ovoz yordamchisi»ni yoqing.",
		no_input: "Mikrofon topilmadi yoki unga ruxsat yo'q. Mikrofonni ulang va tizim sozlamalarida unga ruxsat bering.",
		silent: "Ovoz eshitilmadi. To'g'ri mikrofon tanlangani va u o'chirilmaganini tekshiring.",
		engine_loading: "Nutq modeli hali ochilmoqda. Bir necha soniyadan keyin qayta bosing.",
		engine_downloading: "Nutq modeli hali yuklanmoqda. Tugashini kuting.",
		engine_no_network: "Nutq modeli yuklanmadi. Internetni tekshiring.",
		engine_failed: "Nutq modeli ishlamadi. «Ovoz yordamchisi»ni yopib, qayta oching.",
		stt_failed: "Serverdagi STT modeli javob bermadi. Sozlamalarda «Shu kompyuterda»ni tanlang.",
		busy: "Oldingi yozuv hali matnga aylantirilmoqda.",
		bad_url: "Model manzili noto'g'ri. Sozlamalarda tekshiring.",
		llm_unreachable: "Model serveriga ulanib bo'lmadi. Internet va sozlamalardagi manzilni tekshiring.",
		autostart_failed: "O'zi ochilishini sozlab bo'lmadi.",
		not_found: "«Ovoz yordamchisi» dasturini yangilang.",
		not_recording: "Yozuv allaqachon to'xtagan. Qaytadan boshlang."
	};

	function request(path, options, headers) {
		options.headers = Object.assign({ "X-Ovoz-Token": cfg.helperToken }, headers);
		return fetch(HELPER + path, options).catch(function (e) {
			if (e.name === "AbortError") throw e;
			throw new Error(OFFLINE);
		});
	}

	function helperError(j) {
		var e = new Error(HELPER_ERRORS[j.error] || "«Ovoz yordamchisi» xatosi: " + j.error);
		e.code = j.error;
		return e;
	}

	function helper(method, path, headers) {
		return request(path, { method: method }, headers).then(function (r) {
			return r.json().then(function (j) { if (!r.ok) throw helperError(j); return j; });
		});
	}

	function modelHeaders() {
		var h = { "X-Ovoz-Base": cfg.baseUrl };
		if (cfg.apiKey) h.Authorization = "Bearer " + cfg.apiKey;
		return h;
	}

	/* Birinchi ochilishda dastur, nutq modeli va AI model tayyor bo'lguncha nima qilish kerakligini ko'rsatadi. */
	function notice(title, text, part) {
		$("setup").hidden = !title;
		$("setupTitle").textContent = title || "";
		$("setupText").textContent = text || "";
		$("setupMeter").hidden = part === undefined;
		$("setupBar").style.width = Math.round((part || 0) * 100) + "%";
	}

	function watchHelper() {
		helper("GET", "/status").then(function (j) {
			$("autostart").disabled = j.autostart === undefined;
			if (document.activeElement !== $("autostart")) $("autostart").checked = !!j.autostart;
			if (j.engine === "downloading") {
				var mb = function (n) { return Math.round(n / 1e6); };
				notice("Nutq modeli yuklanmoqda", mb(j.modelDone) + " / " + mb(j.modelTotal) + " MB. Bu faqat birinchi safar kerak.", j.modelTotal ? j.modelDone / j.modelTotal : 0);
			} else if (j.engine === "loading") notice("Nutq modeli ochilmoqda", "Bir necha soniya kuting.");
			else if (j.engine !== "ready") notice("Nutq modeli tayyor emas", HELPER_ERRORS["engine_" + j.engine]);
			else if (!configured()) notice("Bitta qadam qoldi", "Pastdagi «Sozlamalar»da AI modelni ulang.");
			else notice();
			return j.engine === "ready" ? 5000 : 1000;
		}, function (e) {
			notice(e.code === "unauthorized" ? "Panel ulanmadi" : "Dastur ochiq emas", e.message);
			$("tokenBox").hidden = e.code !== "unauthorized";
			return 2000;
		}).then(function (ms) { setTimeout(watchHelper, ms); });
	}

	// ---------------- Bosqichlar ----------------
	var STEPS = {
		stt: ["Nutq matnga aylantirilmoqda", "Nutq matnga aylantirildi"],
		think: ["Model javobi kutilmoqda", "Model tahlil qildi"],
		write: ["Matn yozilmoqda", "Matn yozildi"]
	};
	var steps = [], stepTimer = null;

	function beginSteps(ids) {
		steps = ids.map(function (id) { return { id: id, status: "wait", label: STEPS[id][0] }; });
		$("thoughtBox").hidden = true;
		$("thought").textContent = "";
		clearInterval(stepTimer);
		stepTimer = setInterval(drawSteps, 1000);
		nextStep(ids[0]);
	}

	function nextStep(id) {
		steps.forEach(function (s) {
			if (s.status === "active") closeStep(s, "done");
			if (s.id === id) { s.status = "active"; s.from = Date.now(); }
		});
		drawSteps();
	}

	function closeStep(s, status) {
		s.status = status;
		s.took = (Date.now() - s.from) / 1000;
		if (status === "done") s.label = STEPS[s.id][1];
	}

	function endSteps(ok) {
		steps.forEach(function (s) { if (s.status === "active") closeStep(s, ok ? "done" : "failed"); });
		clearInterval(stepTimer);
		drawSteps();
	}

	function labelStep(id, text) {
		steps.forEach(function (s) { if (s.id === id && s.status === "active") s.label = text; });
	}

	function drawSteps() {
		var box = $("steps");
		box.hidden = !steps.length;
		steps.forEach(function (s, i) {
			var li = box.children[i];
			if (!li) {
				li = box.appendChild(document.createElement("li"));
				li.innerHTML = '<i aria-hidden="true"></i><span></span><span class="time" aria-live="off"></span>';
			}
			li.className = s.status;
			li.children[0].textContent = s.status === "done" ? "✓" : s.status === "failed" ? "✕" : "";
			if (li.children[1].textContent !== s.label) li.children[1].textContent = s.label;
			li.children[2].textContent = s.status === "wait" ? "" : Core.clock(s.status === "active" ? (Date.now() - s.from) / 1000 : s.took);
		});
		while (box.children.length > steps.length) box.removeChild(box.lastChild);
	}

	function showThought(text) {
		labelStep("think", "Model o'ylamoqda");
		$("thoughtBox").hidden = false;
		$("thought").textContent = text.trim();
		$("thought").scrollTop = $("thought").scrollHeight;
	}

	// ---------------- Yozish ----------------
	var LABELS = { idle: "Bosing va masalani tushuntiring", starting: "Mikrofon yoqilmoqda…", transcribing: "Yozuv qabul qilindi" };

	function setState(s) {
		state = s;
		$("btnRec").classList.toggle("on", s === "recording");
		$("btnRec").disabled = s === "starting" || s === "transcribing" || !!writing;
		$("btnRec").setAttribute("aria-label", s === "recording" ? "Yozishni tugatish" : "Yozishni boshlash");
		$("btnCancel").hidden = s !== "recording";
		$("recText").textContent = s === "recording" ? "0:00. Tugatgach, yana bosing" : writing ? "Model ishlayapti, biroz kuting" : LABELS[s];
		$("level").style.width = "0";
		clearInterval(poll);
		if (s === "recording" || s === "transcribing") poll = setInterval(tick, 250);
		refreshWrite();
	}

	function tick() {
		helper("GET", "/status").then(function (j) {
			if (state === "transcribing" && j.total > 1) {
				labelStep("stt", STEPS.stt[0] + " (" + Math.min(j.done + 1, j.total) + "/" + j.total + " qism)");
				drawSteps();
			}
			if (state !== "recording") return;
			if (j.state !== "recording") { setState("idle"); showError(HELPER_ERRORS.not_recording); return; }
			$("recText").textContent = Core.clock(j.seconds) + ". Tugatgach, yana bosing";
			$("level").style.width = Math.min(100, Math.round(Math.sqrt(j.level) * 180)) + "%";
		}, function (e) { if (state === "recording") { setState("idle"); showError(e.message); } });
	}

	function sttHeaders() { return cfg.sttModel ? Object.assign(modelHeaders(), { "X-Ovoz-Stt": cfg.sttModel }) : {}; }

	function toggleRecord() {
		showError();
		if (state === "recording") return stopRecord();
		if (state !== "idle" || writing) return;
		steps = []; drawSteps();
		$("thoughtBox").hidden = true;
		setState("starting");
		helper("POST", "/start", sttHeaders()).then(function () { setState("recording"); }, fail);
	}

	function stopRecord() {
		var auto = cfg.autoWrite && configured();
		setState("transcribing");
		beginSteps(auto ? ["stt", "think", "write"] : ["stt"]);
		helper("POST", "/stop", sttHeaders()).then(function (j) {
			var box = $("transcript");
			box.value = (box.value.trim() ? box.value.trim() + "\n" : "") + j.text.trim();
			setState("idle");
			if (auto) return write(true);
			endSteps(true);
			if (!configured()) showError("Matn tayyor. Uni tahlil qilish uchun «Sozlamalar»da AI modelni ulang.");
		}).catch(fail);
	}

	function fail(e) { endSteps(false); setState("idle"); showError(e.message); }

	// ---------------- Model ----------------
	function modelError(status) {
		if (status === 401 || status === 403) return "Model tokenni qabul qilmadi. Sozlamalarda API tokenni tekshiring.";
		if (status === 404) return "Model yoki manzil topilmadi. Sozlamalarda manzil va modelni tekshiring.";
		if (status === 429) return "So'rovlar chegarasi yoki hisobdagi mablag' tugagan. Birozdan keyin qayta urinib ko'ring.";
		return "Model serveri xato qaytardi (" + status + "). Birozdan keyin qayta urinib ko'ring.";
	}

	/* So'rov yordamchi dastur orqali boradi: brauzer cheklovlari (CORS) xalaqit bermaydi. */
	function api(path, options) {
		options = options || {};
		var h = modelHeaders();
		if (options.body) h["Content-Type"] = "application/json";
		return request("/llm" + path, options, h).then(function (r) {
			if (r.ok) return r;
			if (r.headers.get("X-Ovoz-Upstream")) { var e = new Error(modelError(r.status)); e.status = r.status; throw e; }
			return r.json().then(function (j) { throw helperError(j); });
		});
	}

	function selectedText() {
		if (!$("useSelection").checked) return Promise.resolve("");
		return new Promise(function (resolve) {
			window.Asc.plugin.executeMethod("GetSelectedText", [{ Numbering: true, TableCellSeparator: "\t", TableRowSeparator: "\n", ParaSeparator: "\n" }],
				function (t) { resolve((t || "").trim()); });
		});
	}

	function render(final) {
		output = Core.cleanOutput(output);
		$("resultBox").hidden = !output;
		$("result").innerHTML = Core.toHtml(output);
		$("btnInsert").disabled = $("btnCopy").disabled = $("btnSpeak").disabled = !final;
		$("btnSpeak").hidden = !cfg.ttsModel;
	}

	function refreshWrite() {
		$("btnWrite").textContent = writing ? "To'xtatish" : "Tahlil qilib yozish";
		$("btnWrite").disabled = !writing && (state !== "idle" || !$("transcript").value.trim());
	}

	function ask(messages, signal) {
		function send(body) { return api("/chat/completions", { method: "POST", signal: signal, body: JSON.stringify(body) }); }
		var body = { model: cfg.model, stream: true, messages: messages };
		return send(Object.assign({ temperature: 0.2 }, body)).catch(function (e) {
			if (e.status !== 400) throw e;
			return send(body); // ba'zi modellar temperature'ni qabul qilmaydi
		});
	}

	function write(continued) {
		if (writing) { writing.abort(); return; }
		var transcript = $("transcript").value.trim();
		if (!transcript) return;
		if (!configured()) return openSettings();
		showError();
		stopSpeaking();
		var ctl = writing = new AbortController();
		var raw = "", thought = "", typing = false;
		if (continued === true) nextStep("think"); else beginSteps(["think", "write"]);
		output = ""; render(false);
		setState("idle");
		selectedText().then(function (sel) {
			return ask(Core.buildMessages(cfg.mode, transcript, sel), ctl.signal);
		}).then(function (r) {
			var reader = r.body.getReader(), dec = new TextDecoder();
			var sse = Core.createStreamReader(function (t) { raw += t; }, function (t) { thought += t; });
			function show() {
				var t = thought + Core.inlineThought(raw);
				if (t && !typing) showThought(t);
				output = raw; render(false);
				if (output && !typing) { typing = true; nextStep("write"); }
			}
			return (function next() {
				return reader.read().then(function (p) {
					if (p.done) { sse.push(dec.decode()); sse.end(); show(); return; }
					sse.push(dec.decode(p.value, { stream: true }));
					show();
					return next();
				});
			})();
		}).then(function () {
			output = raw; render(true);
			if (!output) throw new Error("Model bo'sh javob qaytardi. Qayta urinib ko'ring yoki boshqa modelni tanlang.");
			endSteps(true);
		}).catch(function (e) {
			output = raw; render(true);
			endSteps(false);
			showError(e.name === "AbortError" ? "" : e.message);
		}).then(function () { writing = null; setState("idle"); });
	}

	// ---------------- Hujjat ----------------
	function flash(btn, text) {
		var old = btn.getAttribute("data-label") || btn.textContent;
		btn.setAttribute("data-label", old);
		btn.textContent = text;
		clearTimeout(btn._t);
		btn._t = setTimeout(function () { btn.textContent = old; }, 1800);
	}

	function insert() {
		if (!output) return;
		var word = window.Asc.plugin.info && window.Asc.plugin.info.editorType === "word";
		window.Asc.plugin.executeMethod(word ? "PasteHtml" : "PasteText", [word ? Core.toHtml(output) : Core.toPlain(output)], function () {
			flash($("btnInsert"), "Qo'yildi");
		});
	}

	function copy() {
		var ta = document.createElement("textarea");
		ta.value = Core.toPlain(output);
		document.body.appendChild(ta); ta.select();
		var ok = document.execCommand("copy");
		ta.remove();
		flash($("btnCopy"), ok ? "Nusxa olindi" : "Nusxa olinmadi");
	}

	function stopSpeaking() {
		if (player) { player.pause(); URL.revokeObjectURL(player.src); player = null; }
		$("btnSpeak").textContent = "Tinglash";
	}

	function speak() {
		if (player) return stopSpeaking();
		showError();
		var btn = $("btnSpeak");
		btn.disabled = true;
		btn.textContent = "Tayyorlanmoqda…";
		var body = { model: cfg.ttsModel, input: Core.toPlain(output), response_format: "mp3" };
		if (cfg.ttsVoice) body.voice = cfg.ttsVoice;
		api("/audio/speech", { method: "POST", body: JSON.stringify(body) }).then(function (r) { return r.blob(); }).then(function (audio) {
			player = new Audio(URL.createObjectURL(audio));
			player.onended = stopSpeaking;
			btn.textContent = "To'xtatish";
			return player.play();
		}).catch(function (e) { stopSpeaking(); showError(e.message); }).then(function () { btn.disabled = false; });
	}

	// ---------------- Sozlamalar ----------------
	function fill(id, first, ids, value, note) {
		var box = $(id);
		box.innerHTML = "";
		function add(v, text, disabled) {
			var o = document.createElement("option");
			o.value = v; o.textContent = text; o.disabled = !!disabled;
			box.appendChild(o);
		}
		if (first) add("", first);
		if (value && ids.indexOf(value) < 0) ids = [value].concat(ids);
		ids.forEach(function (i) { add(i, i + (note ? " (" + note + ")" : ""), note); });
		box.value = value;
	}

	function fillModels() {
		var by = { chat: [], stt: [], tts: [], other: [] };
		cfg.modelIds.forEach(function (i) { by[Core.modelKind(i)].push(i); });
		var none = "serverda xizmat yo'q";
		fill("model", "", by.chat, cfg.model);
		fill("sttModel", "Shu kompyuterda (o'zbekcha, internetsiz)", by.stt, cfg.sttModel, cfg.speech.stt ? "" : none);
		fill("ttsModel", "O'chirilgan", by.tts, cfg.ttsModel, cfg.speech.tts ? "" : none);
		$("voiceBox").hidden = !cfg.ttsModel;
		return by;
	}

	/* Bo'sh so'rov: xizmat bo'lsa server 400/422 qaytaradi, bo'lmasa 404. */
	function hasEndpoint(path) {
		return request("/llm" + path, { method: "POST", body: "{}" }, Object.assign({ "Content-Type": "application/json" }, modelHeaders()))
			.then(function (r) { return r.status !== 404 && r.status !== 405 && r.status < 500; }, function () { return false; });
	}

	function loadModels() {
		return api("/models").then(function (r) { return r.json(); }).then(function (j) {
			return Promise.all([hasEndpoint("/audio/transcriptions"), hasEndpoint("/audio/speech")]).then(function (has) {
				cfg.modelIds = (j.data || []).map(function (m) { return m.id; });
				cfg.speech = { stt: has[0], tts: has[1] };
				if (!has[0]) cfg.sttModel = "";
				if (!has[1]) cfg.ttsModel = "";
				var chat = cfg.modelIds.filter(function (i) { return Core.modelKind(i) === "chat"; });
				if (!cfg.model && chat.length) cfg.model = chat[0];
				save();
				return fillModels();
			});
		});
	}

	function showService() {
		var service = Core.serviceOf(Core.normalizeBaseUrl($("baseUrl").value));
		$("service").value = service.id;
		$("serviceHint").textContent = service.hint;
		$("keyBox").hidden = !!service.noKey;
	}

	function pickService() {
		var service = Core.SERVICES.filter(function (x) { return x.id === $("service").value; })[0];
		if ($("baseUrl").value !== service.url) $("apiKey").value = ""; // token boshqa xizmatga ketib qolmasin
		$("baseUrl").value = service.url;
		cfg.modelIds = [];
		cfg.model = cfg.sttModel = cfg.ttsModel = "";
		fillModels();
		showService();
	}

	function openSettings() {
		fillModels();
		FIELDS.forEach(function (f) { $(f).value = cfg[f]; });
		$("autoWrite").checked = cfg.autoWrite;
		$("checkModel").textContent = $("checkSpeech").textContent = "";
		showService();
		$("main").hidden = true; $("settings").hidden = false;
	}
	function closeSettings() {
		$("btnSpeak").hidden = !cfg.ttsModel;
		 $("settings").hidden = true; $("main").hidden = false; }

	function saveAndCheck() {
		FIELDS.forEach(function (f) { cfg[f] = $(f).value.trim(); });
		cfg.baseUrl = $("baseUrl").value = Core.normalizeBaseUrl(cfg.baseUrl);
		cfg.autoWrite = $("autoWrite").checked;
		save();
		$("checkModel").textContent = "Tekshirilmoqda…";
		$("checkSpeech").textContent = "";
		loadModels().then(function (by) {
			$("checkModel").textContent = by.chat.indexOf(cfg.model) >= 0 ? "Tayyor: «" + cfg.model + "» modeli ulandi. Jami " + cfg.modelIds.length + " ta model topildi."
				: "Serverda «" + cfg.model + "» modeli yo'q. Ro'yxatdan boshqasini tanlab, qayta saqlang.";
			$("checkSpeech").textContent = ["stt", "tts"].map(function (k) {
				var name = k.toUpperCase();
				if (by[k].length) return name + ": " + by[k].join(", ") + (cfg.speech[k] ? "." : ". Serverda bu xizmatning manzili ochilmagan.");
				return cfg.speech[k] ? name + ": xizmat bor, lekin ro'yxatda modeli topilmadi." : name + ": serverda topilmadi.";
			}).join(" ");
		}).catch(function (e) { $("checkModel").textContent = e.message; });
	}

	function init() {
		cfg = load();
		Core.MODES.forEach(function (m) {
			var o = document.createElement("option");
			o.value = m.id; o.textContent = m.name;
			$("mode").appendChild(o);
		});
		$("mode").value = cfg.mode;
		Core.SERVICES.forEach(function (x) {
			var o = document.createElement("option");
			o.value = x.id; o.textContent = x.name;
			$("service").appendChild(o);
		});
		$("service").onchange = pickService;
		$("baseUrl").onchange = showService;
		$("autostart").onchange = function () {
			var box = this;
			helper("POST", "/autostart?on=" + (box.checked ? 1 : 0)).catch(function (e) { box.checked = !box.checked; $("checkModel").textContent = e.message; });
		};
		$("useSelection").checked = cfg.useSelection;
		$("mode").onchange = function () { cfg.mode = this.value; save(); };
		$("useSelection").onchange = function () { cfg.useSelection = this.checked; save(); };
		$("transcript").oninput = refreshWrite;
		$("btnRec").onclick = toggleRecord;
		$("btnCancel").onclick = function () { setState("idle"); helper("POST", "/cancel").catch(function (e) { showError(e.message); }); };
		$("btnWrite").onclick = function () { write(); };
		$("btnInsert").onclick = insert;
		$("btnCopy").onclick = copy;
		$("btnSpeak").onclick = speak;
		$("ttsModel").onchange = function () { $("voiceBox").hidden = !this.value; };
		$("btnSettings").onclick = openSettings;
		$("btnBack").onclick = function () { cfg = load(); closeSettings(); };
		$("btnSave").onclick = saveAndCheck;
		setState("idle");
		watchHelper();
	}

	window.Asc.plugin.init = function () { if (!cfg) init(); };
	window.Asc.plugin.button = function () { this.executeCommand("close", ""); };
	window.Asc.plugin.onThemeChanged = function (theme) { window.Asc.plugin.onThemeChangedBase(theme); };
})(window);
