const assert = require("assert"), C = require("../plugin/scripts/core.js");
// oqim har qanday joyda uzilsa ham matn butun; finish_reason bilan kelgan oxirgi bo'lak yo'qolmaydi
const sse = ['Salom', ' "dunyo"', '\n- oʻzbek'].map((c, i) => "data: " + JSON.stringify({ choices: [{ delta: { content: c }, finish_reason: i === 2 ? "stop" : null }] }) + "\r\n\r\n").join("") + "data: [DONE]";
for (let n = 1; n <= sse.length; n++) {
	let out = ""; const r = C.createStreamReader(t => out += t);
	for (let i = 0; i < sse.length; i += n) r.push(sse.slice(i, i + n));
	r.end(); assert.strictEqual(out, 'Salom "dunyo"\n- oʻzbek');
}
assert.throws(() => C.createStreamReader(() => {}).push('data: {"error":{"message":"x"}}\n'), /x/);
assert.strictEqual(C.cleanOutput("<think>a\nb</think>\n```markdown\n# A\n```"), "# A");
assert.strictEqual(C.cleanOutput("<think>tugamagan"), "");
assert.strictEqual(C.toHtml("## A\nbir\nikki\n\n- **x**\n- y\n\n1. z"), "<h2>A</h2><p>bir<br>ikki</p><ul><li><b>x</b></li><li>y</li></ul><ol><li>z</li></ol>");
assert.strictEqual(C.toHtml("- a\n\n- b"), "<ul><li>a</li><li>b</li></ul>");
assert.ok(!C.toHtml('<img src=x onerror=1> **<script>**').match(/<(img|script)/));
assert.strictEqual(C.toHtml("2*3*4"), "<p>2*3*4</p>");
assert.strictEqual(C.toPlain("## A\n- **b**"), "A\n• b");
assert.strictEqual(C.clock(65.9), "1:05");
const m = C.buildMessages("text", "gap", "sel"); assert.ok(m[1].content.includes("sel") && m[1].content.includes("gap"));
for (const [a, b] of [["https://s.uz", "https://s.uz/v1"], ["s.uz/", "https://s.uz/v1"], ["https://s.uz/v1/", "https://s.uz/v1"], ["https://s.uz/v1/chat/completions", "https://s.uz/v1"], ["http://10.0.0.1:8000", "http://10.0.0.1:8000/v1"], ["https://s.uz/api/openai", "https://s.uz/api/openai"], ["", ""]])
	assert.strictEqual(C.normalizeBaseUrl(a), b);
for (const [a, b] of [["smart", "chat"], ["fast", "chat"], ["mistral-nano", "chat"], ["whisper-large-v3", "stt"], ["stt", "stt"], ["uz-stt-v1", "stt"], ["Qwen3-ASR", "stt"], ["tts-1", "tts"], ["kokoro", "tts"], ["text-embedding-3", "other"]])
	assert.strictEqual(C.modelKind(a), b, a);
{
	let text = "", thought = ""; const r = C.createStreamReader(t => text += t, t => thought += t);
	r.push('data: {"choices":[{"delta":{"reasoning_content":"o\'yla"}}]}\ndata: {"choices":[{"delta":{"content":"javob"}}]}\n');
	assert.deepStrictEqual([text, thought], ["javob", "o'yla"]);
}
assert.strictEqual(C.inlineThought("<think>a b"), "a b"); assert.strictEqual(C.inlineThought("<think>a</think>c"), "a"); assert.strictEqual(C.inlineThought("matn"), "");
assert.strictEqual(C.serviceOf("http://localhost:11434/v1").id, "ollama"); assert.strictEqual(C.serviceOf("https://x.uz/v1").id, "own");
assert.strictEqual(require("../package.json").version, require("../plugin/config.json").version);
console.log("core: ok");
