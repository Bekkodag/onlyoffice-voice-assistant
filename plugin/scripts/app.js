/*
 * Ovozli yordamchi: panel. Ovozni Mac'dagi yordamchi dastur yozadi, bu yerda matn tahlil qilinib hujjatga qo'yiladi.
 */
(function (window) {
	"use strict";

	var HELPER = "http://127.0.0.1:47820";
	var KEY = "ovozli-yordamchi:v1";
	var DEFAULTS = { helperToken: "", baseUrl: "", apiKey: "", model: "fast", sttModel: "", ttsModel: "", ttsVoice: "", modelIds: [], speech: {}, mode: "brief", autoWrite: true, useSelection: false };
	var FIELDS = ["helperToken", "baseUrl", "apiKey", "model", "sttModel", "ttsModel", "ttsVoice"];

	var Core = window.OvozCore;
	var cfg, state = "idle", poll = null, output = "", writing = null, player = null;
	var $ = function (id) { return document.getElementById(id); };

	function load() {
		var saved = {};
		try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { }
		saved = Object.assign({}, DEFAULTS, saved);
		saved.baseUrl = Core.normalizeBaseUrl(saved.baseUrl);
		return saved;
	}
	function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) { } }

	function showError(text) { $("error").textContent = text || ""; $("error").hidden = !text; }

	// ---------------- Yordamchi dastur ----------------
	var HELPER_ERRORS = {
		unauthorized: "Ulanish kodi mos emas. Sozlamalarda kodni yangilang.",
		mic_denied: "Mikrofonga ruxsat yo'q. System Settings → Privacy & Security → Microphone bo'limida «Ovoz yordamchisi»ni yoqing.",
		no_input: "Mikrofon topilmadi. Uni ulab, qayta bosing.",
		silent: "Ovoz eshitilmadi. Mikrofon tanlangani va o'chirilmaganini tekshiring.",
		engine_loading: "Nutq modeli hali yuklanmoqda. Bir necha soniyadan keyin qayta bosing.",
		engine_failed: "Nutq modeli ishlamadi. Yordamchi dasturni yopib, qayta oching.",
		not_found: "Bu amal uchun «Ovoz yordamchisi» dasturini yangilash kerak.",
		not_recording: "Yozuv allaqachon to'xtagan. Qaytadan boshlang."
	};

	function helper(method, path) {
		return fetch(HELPER + path, { method: method, headers: { "X-Ovoz-Token": cfg.helperToken } }).then(function (r) {
			if (r.ok && r.headers.get("Content-Type") === "audio/wav") return r.blob();
			return r.json().then(function (j) {
				if (!r.ok) { var e = new Error(HELPER_ERRORS[j.error] || "Yordamchi dastur xatosi: " + j.error); e.code = j.error; throw e; }
				return j;
			});
		}, function () {
			throw new Error("«Ovoz yordamchisi» dasturi ishlamayapti. Uni Applications papkasidan oching.");
		});
	}

	var LABELS = { idle: "Bosing va masalani tushuntiring", starting: "Mikrofon yoqilmoqda…", recording: "", transcribing: "Matnga aylantirilmoqda…" };

	function setState(s) {
		state = s;
		$("btnRec").classList.toggle("on", s === "recording");
		$("btnRec").disabled = s === "starting" || s === "transcribing";
		$("btnRec").setAttribute("aria-label", s === "recording" ? "Yozishni tugatish" : "Yozishni boshlash");
		$("btnCancel").hidden = s !== "recording";
		$("recText").textContent = s === "recording" ? "0:00. Tugatgach, yana bosing" : LABELS[s];
		$("level").style.width = "0";
		clearInterval(poll);
		if (s === "recording") poll = setInterval(tick, 250);
		refreshWrite();
	}

	function tick() {
		helper("GET", "/status").then(function (j) {
			if (state !== "recording") return;
			if (j.state !== "recording") { setState("idle"); showError(HELPER_ERRORS.not_recording); return; }
			$("recText").textContent = Core.clock(j.seconds) + ". Tugatgach, yana bosing";
			$("level").style.width = Math.min(100, Math.round(Math.sqrt(j.level) * 180)) + "%";
		}, function (e) { if (state === "recording") { setState("idle"); showError(e.message); } });
	}

	function toggleRecord() {
		showError();
		if (state === "recording") return stopRecord();
		if (state !== "idle") return;
		if (!cfg.helperToken) return openSettings();
		setState("starting");
		helper("POST", "/start").then(function () { setState("recording"); }, fail);
	}

	function stopRecord() {
		setState("transcribing");
		(cfg.sttModel ? helper("POST", "/stop-audio").then(transcribeOnServer) : helper("POST", "/stop")).then(function (j) {
			var box = $("transcript");
			box.value = (box.value.trim() ? box.value.trim() + "\n" : "") + j.text.trim();
			setState("idle");
			if (cfg.autoWrite && cfg.apiKey) write();
		}).catch(fail);
	}

	function transcribeOnServer(audio) {
		var form = new FormData();
		form.append("file", audio, "nutq.wav");
		form.append("model", cfg.sttModel);
		form.append("language", "uz");
		form.append("response_format", "json");
		return api("/audio/transcriptions", { method: "POST", body: form }).then(function (r) { return r.json(); }).then(function (j) {
			if (!j.text || !j.text.trim()) throw new Error("Serverdagi STT modeli bo'sh javob qaytardi.");
			return j;
		});
	}

	function fail(e) {
		// Eski yordamchi dastur "/stop-audio"ni bilmaydi: mikrofon ochiq qolmasin.
		if (e.code === "not_found") helper("POST", "/cancel").catch(function () { });
		setState("idle");
		showError(e.message);
	}

	// ---------------- Model ----------------
	function modelError(status) {
		if (status === 401 || status === 403) return "Model tokenni qabul qilmadi. Sozlamalarda API tokenni tekshiring.";
		if (status === 404) return "Model yoki manzil topilmadi. Sozlamalarda manzil va model nomini tekshiring.";
		return "Model serveri xato qaytardi (" + status + "). Birozdan keyin qayta urinib ko'ring.";
	}

	function api(path, options) {
		options = options || {};
		options.headers = { "Authorization": "Bearer " + cfg.apiKey };
		if (typeof options.body === "string") options.headers["Content-Type"] = "application/json";
		return fetch(cfg.baseUrl + path, options).then(function (r) {
			if (!r.ok) throw new Error(modelError(r.status));
			return r;
		}, function (e) {
			if (e.name === "AbortError") throw e;
			throw new Error("Model serveriga ulanib bo'lmadi. Tarmoq va sozlamalardagi manzilni tekshiring.");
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

	function write() {
		if (writing) { writing.abort(); return; }
		var transcript = $("transcript").value.trim();
		if (!transcript) return;
		if (!cfg.apiKey || !cfg.baseUrl) return openSettings();
		showError();
		var ctl = writing = new AbortController();
		var raw = "";
		refreshWrite();
		selectedText().then(function (sel) {
			return api("/chat/completions", {
				method: "POST", signal: ctl.signal,
				body: JSON.stringify({ model: cfg.model, stream: true, temperature: 0.2, messages: Core.buildMessages(cfg.mode, transcript, sel) })
			});
		}).then(function (r) {
			var reader = r.body.getReader(), dec = new TextDecoder();
			var sse = Core.createStreamReader(function (t) { raw += t; });
			return (function next() {
				return reader.read().then(function (p) {
					if (p.done) { sse.push(dec.decode()); sse.end(); return; }
					sse.push(dec.decode(p.value, { stream: true }));
					output = raw; render(false);
					return next();
				});
			})();
		}).then(function () {
			output = raw; render(true);
			if (!output) showError("Model bo'sh javob qaytardi. Qayta urinib ko'ring yoki boshqa modelni tanlang.");
		}).catch(function (e) {
			output = raw; render(true);
			if (e.name !== "AbortError") showError(e.message);
		}).then(function () { writing = null; refreshWrite(); });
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
		fill("sttModel", "Shu Mac'da (rubaiSTT, o'zbekcha)", by.stt, cfg.sttModel, cfg.speech.stt ? "" : none);
		fill("ttsModel", "O'chirilgan", by.tts, cfg.ttsModel, cfg.speech.tts ? "" : none);
		$("voiceBox").hidden = !cfg.ttsModel;
		return by;
	}

	/* Bo'sh so'rov: xizmat bo'lsa server 400/422 qaytaradi, bo'lmasa 404. */
	function hasEndpoint(path) {
		return fetch(cfg.baseUrl + path, { method: "POST", headers: { "Authorization": "Bearer " + cfg.apiKey, "Content-Type": "application/json" }, body: "{}" })
			.then(function (r) { return r.status !== 404 && r.status !== 405 && r.status < 500; }, function () { return false; });
	}

	function loadModels() {
		return api("/models").then(function (r) { return r.json(); }).then(function (j) {
			return Promise.all([hasEndpoint("/audio/transcriptions"), hasEndpoint("/audio/speech")]).then(function (has) {
				cfg.modelIds = (j.data || []).map(function (m) { return m.id; });
				cfg.speech = { stt: has[0], tts: has[1] };
				if (!has[0]) cfg.sttModel = "";
				if (!has[1]) cfg.ttsModel = "";
				save();
				return fillModels();
			});
		});
	}

	function openSettings() {
		fillModels();
		FIELDS.forEach(function (f) { $(f).value = cfg[f]; });
		$("autoWrite").checked = cfg.autoWrite;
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
		$("checkHelper").textContent = $("checkModel").textContent = "Tekshirilmoqda…";
		$("checkSpeech").textContent = "";
		helper("GET", "/status").then(function (j) {
			$("checkHelper").textContent = j.engine === "ready" ? "Ovoz yordamchisi: ulandi." : "Ovoz yordamchisi: ulandi, nutq modeli yuklanmoqda.";
		}, function (e) { $("checkHelper").textContent = "Ovoz yordamchisi: " + e.message; });
		loadModels().then(function (by) {
			$("checkModel").textContent = by.chat.indexOf(cfg.model) >= 0 ? "AI model: ulandi, " + cfg.modelIds.length + " ta model topildi."
				: "Serverda «" + cfg.model + "» modeli yo'q. Ro'yxatdan boshqasini tanlab, qayta saqlang.";
			$("checkSpeech").textContent = ["stt", "tts"].map(function (k) {
				var name = k.toUpperCase();
				if (by[k].length) return name + ": " + by[k].join(", ") + (cfg.speech[k] ? "." : ". Serverda bu xizmatning manzili ochilmagan.");
				return cfg.speech[k] ? name + ": xizmat bor, lekin ro'yxatda modeli topilmadi." : name + ": serverda topilmadi.";
			}).join(" ");
		}).catch(function (e) { $("checkModel").textContent = "AI model: " + e.message; });
	}

	function init() {
		cfg = load();
		Core.MODES.forEach(function (m) {
			var o = document.createElement("option");
			o.value = m.id; o.textContent = m.name;
			$("mode").appendChild(o);
		});
		$("mode").value = cfg.mode;
		$("useSelection").checked = cfg.useSelection;
		$("mode").onchange = function () { cfg.mode = this.value; save(); };
		$("useSelection").onchange = function () { cfg.useSelection = this.checked; save(); };
		$("transcript").oninput = refreshWrite;
		$("btnRec").onclick = toggleRecord;
		$("btnCancel").onclick = function () { setState("idle"); helper("POST", "/cancel").catch(function (e) { showError(e.message); }); };
		$("btnWrite").onclick = write;
		$("btnInsert").onclick = insert;
		$("btnCopy").onclick = copy;
		$("btnSpeak").onclick = speak;
		$("ttsModel").onchange = function () { $("voiceBox").hidden = !this.value; };
		$("btnSettings").onclick = openSettings;
		$("btnBack").onclick = closeSettings;
		$("btnSave").onclick = saveAndCheck;
		setState("idle");
	}

	window.Asc.plugin.init = function () { if (!cfg) init(); };
	window.Asc.plugin.button = function () { this.executeCommand("close", ""); };
	window.Asc.plugin.onThemeChanged = function (theme) { window.Asc.plugin.onThemeChangedBase(theme); };
})(window);
