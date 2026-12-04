// Plays 灯谜 (the read face's lantern game) in headless Chromium over CDP: the title, a run, the ending and the
// result screen, with screenshots and checks. Usage:
//   node tools/play_lanterns.mjs <base url> <outdir> <width> <win|lose|mixed>
// win: a wrong reading on the first lantern, a hint on the third, the rest right (one by key on a desktop).
// lose: no answers: the lanterns get away until the hearts are gone. mixed: one gets away, then the rest right.
// Q=<search> picks the cards (default face:read), e.g. Q='face:read tag:stage::02'.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const [BASE, OUT, WIDTH = "390", MODE = "win"] = process.argv.slice(2);
const Q = encodeURIComponent(process.env.Q || "face:read");
const width = Number(WIDTH), mobile = width < 700;
mkdirSync(OUT, { recursive: true });
mkdirSync(process.env.TMPDIR ?? `${process.cwd()}/.scratch`, { recursive: true });
const port = 10000 + Math.floor(Math.random() * 20000);
const chrome = spawn("chromium", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TMPDIR ?? `${process.cwd()}/.scratch`}/hd-lantern-prof-${process.pid}`, "--no-first-run", "--hide-scrollbars", "--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
for (let i = 0; i < 80; i++) {
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
    ws = new WebSocket(list.find((t) => t.type === "page").webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    break;
  } catch { await sleep(200); }
}
let id = 0;
const pending = new Map(), errors = [], contexts = new Set();
ws.onmessage = (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  if (d.method === "Runtime.executionContextCreated") contexts.add(d.params.context.id);
  if (d.method === "Runtime.executionContextDestroyed") contexts.delete(d.params.executionContextId);
  if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails?.exception?.description?.split("\n")[0] ?? d.params.exceptionDetails?.text);
  if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map((a) => a.value ?? a.description).join(" "));
};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr, contextId) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) }); if (r.result?.exceptionDetails) return { __err: r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text }; return r.result?.result?.value; };
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, "base64")); };
const log = [];
const check = (label, ok, extra = "") => { const l = `${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`; log.push(l); console.log(l); };
const note = (s) => { log.push(`     ${s}`); console.log(`     ${s}`); };

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height: mobile ? Number(process.env.HEIGHT) || 844 : 800, deviceScaleFactor: mobile ? 3 : 1, mobile });
if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await send("Page.navigate", { url: `${BASE}/study?deck=Hanzi%20Daoshi%20Pixel&q=${Q}&ahead=1` });
await sleep(3500);
let frame = null;
for (let k = 0; k < 30 && !frame; k++) {
  for (const c of contexts) if (await ev(`!!document.querySelector(".hd-stage")`, c)) { frame = c; break; }
  if (!frame) await sleep(300);
}
check("card frame loaded", !!frame);
const st = () => ev(`(() => { const s = document.querySelector(".hd-stage"); return s ? { ...s.dataset } : null; })()`, frame);
const hd = (expr) => ev(`(() => { const h = document.querySelector(".hd-stage").hd; return ${expr}; })()`, frame);
for (let k = 0; k < 60 && (await st())?.ready !== "1"; k++) await sleep(200);
let s = await st();
check("assets loaded", s?.ready === "1");
check("the lantern game runs on the read face", s?.game === "lanterns" && s?.mode === "read", `game=${s?.game} mode=${s?.mode}`);
const geo = async () => {
  const f = await ev(`(() => { const r = document.querySelector('iframe[title="card"]').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
  const c = await ev(`(() => { const r = document.querySelector(".hd-canvas").getBoundingClientRect(); const c = document.querySelector(".hd-canvas"); return { x: r.x, y: r.y, w: r.width, h: r.height, bw: c.width, bh: c.height, fit: document.body.classList.contains("hd-fit") }; })()`, frame);
  return { x: f.x + c.x, y: f.y + c.y, w: c.w, h: c.h, bw: c.bw, bh: c.bh, fit: c.fit };
};
if (!mobile) { await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({ block: "center" })`); await sleep(300); }
const g = await geo();
const SPACE = await hd(`({ W: h.W, H: h.H })`);
check("canvas has size", g.w > 250 && g.h > 400, `css ${Math.round(g.w)}x${Math.round(g.h)}, hd ${SPACE.W}x${SPACE.H} (NH ${SPACE.H / 2}), fit ${g.fit}`);
await shot("1-title");
const at = (lx, ly) => ({ x: g.x + (lx / SPACE.W) * g.w, y: g.y + (ly / SPACE.H) * g.h });
const down = async (p) => mobile
  ? send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p.x, y: p.y }] })
  : (await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y }), send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: 1 }));
const upEv = (p) => mobile ? send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) : send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", buttons: 0, clickCount: 1 });
const tap = async (lx, ly) => { const p = at(lx, ly); await down(p); await upEv(p); };
const key = async (k) => { await send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: /\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}`, text: k }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: /\d/.test(k) ? `Digit${k}` : `Key${k.toUpperCase()}` }); };

await tap(270, SPACE.H / 2); await sleep(600);
s = await st();
check("a tap starts the run", s.phase === "play", s.phase);
const info = await hd(`h.state()`);
note(`encounter ${info.enc}: ${info.max} at once, ${info.rise} s to rise; ${info.left} prompts`);

// Let a few lanterns rise first, for a look at a full street (and so the buttons answer the top one).
const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { const v = await fn(); if (v) return v; await sleep(100); } return null; };
const crowd = Math.min(3, info.max);
await waitFor(async () => (await hd(`h.lanterns()`)).length >= crowd, info.rise * 1000 + 4000);
await sleep(600);
await shot("2-rising");
const L0 = await hd(`h.lanterns()`);
note(`in the air: ${L0.map((l) => `${l.w}[${l.c}] ${l.p}${l.asked ? " *" : l.focus ? " (marked, not readable yet)" : ""}${l.clue ? ` (${l.clue})` : ""}`).join(", ")}`);
check("the marked lantern is the one highest up", L0.length > 0 && L0.find((l) => l.focus)?.p === Math.max(...L0.map((l) => l.p)));
// a blur pauses (the words hide under the veil), a tap resumes
await ev(`window.dispatchEvent(new Event("blur"))`, frame); await sleep(200);
check("blur pauses", (await st()).phase === "paused");
await shot("2b-paused");
await tap(270, SPACE.H / 2); await sleep(200);
check("a tap resumes", (await st()).phase === "play");
const buttons = await hd(`h.buttons()`);
check("three readings and the hint are buttons", ["opt-0", "opt-1", "opt-2", "hint"].every((b) => buttons.some((x) => x.id === b)), buttons.map((b) => b.id).join(","));
const small = buttons.filter((b) => /^opt|hint/.test(b.id)).map((b) => ({ id: b.id, w: (b.w / SPACE.W) * g.w, h: (b.h / SPACE.H) * g.h }));
check("the buttons are at least 44 CSS px", small.every((b) => b.w >= 44 && b.h >= 44), small.map((b) => `${b.id} ${Math.round(b.w)}x${Math.round(b.h)}`).join(" "));

let answered = 0, wrongDone = false, hintDone = false, keyDone = false, escaped = 0, shots = new Set();
const t0 = Date.now();
if (MODE === "lose") {
  let hearts = Number((await st()).hearts);
  while (Date.now() - t0 < 180000) {
    s = await st();
    if (s.phase !== "play") break;
    const h = Number(s.hearts);
    if (h < hearts) {
      hearts = h; escaped++;
      if (escaped === 1) { await sleep(250); await shot("3-escape"); const a = await hd(`h.answer()`); check("an escape answers nothing", a.log.length === 0, JSON.stringify(a.log)); }
    }
    await sleep(100);
  }
  await sleep(900); await shot("4-lost");
  s = await st();
  check("three escapes end the run", ["over", "done", "result"].includes(s.phase) && escaped >= 2, `${s.phase}, escaped ${escaped}`);
} else {
  while (Date.now() - t0 < 240000) {
    s = await st();
    if (s.phase !== "play") break;
    const opts = await hd(`h.options()`);
    if (!opts || !opts.every((o) => o.out || o.x)) { await sleep(80); continue; }
    if (MODE === "mixed" && escaped === 0) {
      // let the marked one get away
      const h0 = Number(s.hearts);
      await waitFor(async () => Number((await st()).hearts) < h0 || (await st()).phase !== "play", info.rise * 1000 + 3000);
      escaped++; await sleep(200); await shot("3-escape");
      const l = await hd(`h.lanterns()`);
      check("the escape cost a heart", Number((await st()).hearts) === h0 - 1);
      await sleep(400);
      continue;
    }
    if (!wrongDone) {
      const bad = opts.find((o) => !o.ok && !o.out);
      await sleep(200);
      await tap(bad.x, bad.y); await sleep(120);
      await shot("3-wrong");
      const now = await hd(`h.options()`);
      check("a wrong reading is crossed out, the lantern stays", now && now.filter((o) => o.out).length === 1 && (await hd(`h.answer()`)).log.length === answered, JSON.stringify(now?.map((o) => [o.p, o.out])));
      wrongDone = true;
      continue;
    }
    if (answered === 2 && !hintDone) {
      const hb = (await hd(`h.buttons()`)).find((b) => b.id === "hint");
      await tap(hb.x, hb.y); await sleep(300);
      await shot("5-hint");
      hintDone = true;
    }
    const right = (await hd(`h.options()`))?.find((o) => o.ok);
    if (!right) { await sleep(80); continue; }
    if (!mobile && answered === 4 && !keyDone) {
      const k = String((await hd(`h.options()`)).findIndex((o) => o.ok) + 1);
      await key(k); keyDone = true;
    } else await tap(right.x, right.y);
    answered++;
    if (answered === 1) { await sleep(120); await shot("4-lit-flare"); await sleep(450); await shot("4b-lit-flight"); }
    if ((await st()).streak >= 5 && !shots.has("lamps")) { shots.add("lamps"); await sleep(500); await shot("6-lamps"); }
    await sleep(380);
  }
  s = await st();
  check("the run ends with every lantern lit", ["won", "done", "result"].includes(s.phase), `${s.phase} after ${answered} answers, ${Math.round((Date.now() - t0) / 1000)} s`);
  await sleep(1500); await shot("7-fireworks");
  await sleep(1200); await shot("7b-fireworks");
}
const a = await hd(`h.answer()`);
const shape = a.log.every((e) => e.length === 5 && typeof e[0] === "string" && Array.from(e[0]).length === 1 && [0, 1, 2].includes(e[4]));
check("the log is in grade.js's shape", shape, JSON.stringify(a.log));
if (MODE === "win") {
  check("the first lantern counts its wrong reading", a.log[0]?.[2] === 1, JSON.stringify(a.log[0]));
  check("the hinted lantern counts as hinted", a.log.some((e) => e[3] === 1), "");
  check("mistakes come back for a second look", a.log.some((e) => e[4] === 2), `${a.log.filter((e) => e[4] === 2).length} second looks`);
}
if (MODE === "lose") check("a lost run names what got away", typeof a.died === "string" && a.died.length === 1, JSON.stringify({ died: a.died, ms: a.ms }));
for (let k = 0; k < 60 && (await st()).phase !== "result"; k++) await sleep(250);
s = await st();
check("the result screen comes", s.phase === "result", s.phase);
await sleep(400);
await shot("8-result");
check("the new result shows coins", await ev(`!document.querySelector('.hd-meta-reward').hidden && /\\+\\d+ 铜钱/.test(document.querySelector('.hd-meta-reward').textContent)`, frame));
await ev(`document.querySelector('.hd-meta-result-book').click()`, frame); await sleep(250);
check("the result book opens", await ev(`!document.querySelector('.hd-meta').hidden && !!document.querySelector('.hd-book-grid')`, frame));
await shot("8b-result-book");
await ev(`document.querySelector('.hd-meta-back').click()`, frame); await sleep(150);
const chips = (await hd(`h.buttons()`)).filter((b) => String(b.id).startsWith("res:"));
check("result chips are tappable", chips.length >= (MODE === "lose" ? 1 : 3), chips.map((c) => c.id).join(" "));
if (chips[0]) { await tap(chips[0].x, chips[0].y); await sleep(300); await shot("9-result-pick"); }
let res = null;
for (const c of contexts) { const r = await ev(`(() => { const k = document.querySelector(".hd-sealed"); return k && k.textContent ? { sealed: k.textContent, per: document.querySelector(".hd-per").textContent, clean: document.querySelector(".hd-clean").textContent } : null; })()`, c); if (r) { res = r; break; } }
check("grade.js graded it (the HTML result is filled)", !!res && res.sealed === String(a.log.length), JSON.stringify(res));
const outer = await ev(`document.body.innerText`);
check("Next / Go again offered", /Go again|Next/.test(outer));
check("no console errors", !errors.length, errors.join(" | "));
writeFileSync(`${OUT}/log.txt`, log.join("\n") + "\n");
writeFileSync(`${OUT}/answer.json`, JSON.stringify(a, null, 1));
chrome.kill();
process.exit(log.some((line) => line.startsWith("FAIL")) ? 1 : 0);
