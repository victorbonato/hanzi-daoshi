// Plays 代书 (the listen face's scribe's stall) in headless Chromium against a running Etude: starts a run, makes a
// wrong stroke, replays a word by tapping the villager, asks for a hint, clears the sheet once, then writes every
// dictated character stroke by stroke (touch on a phone, mouse on a desktop) until the run is won, or (lose)
// writes one and lets the villagers run out of patience. Checks the answer against src/grade.js and the result.
//   [DOTS=1] [PEEK=n] [FOLK=1] [SOUNDOFF=1] [HEIGHT=px] [FILTER=tag:stage::02] node tools/play_scribe.mjs <base-url> <outdir> <width> <win|lose>
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [BASE, OUT, WIDTH = "390", PLAN = "win"] = process.argv.slice(2);
const width = Number(WIDTH), mobile = width < 700;
mkdirSync(OUT, { recursive: true });
const probe = createServer(); await new Promise((r) => probe.listen(0, "127.0.0.1", r));
const port = probe.address().port; await new Promise((r) => probe.close(r));
const profile = mkdtempSync(join(tmpdir(), "hd-scribe-"));
const chrome = spawn("chromium", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
process.on("exit", () => { chrome.kill(); try { rmSync(profile, { recursive: true, force: true }); } catch {} });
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
const ev = async (expr, contextId) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) })).result?.result?.value;
let shotN = 0;
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(`${OUT}/${String(++shotN).padStart(2, "0")}-${name}.png`, Buffer.from(r.result.data, "base64")); };
const log = [];
const check = (label, ok, extra = "") => { const l = `${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`; log.push(l); console.log(l); };

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height: Number(process.env.HEIGHT) || (mobile ? 844 : 800), deviceScaleFactor: mobile ? 3 : 1, mobile });
if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
// FILTER narrows the cards further, such as tag:stage::02
const q = new URLSearchParams({ deck: "Hanzi Daoshi Pixel", q: `face:listen${process.env.FILTER ? " " + process.env.FILTER : ""}`, ahead: "1" });
await send("Page.navigate", { url: `${BASE}/study?${q}` });
await sleep(3500);
let frame = null;
for (let k = 0; k < 30 && !frame; k++) {
  for (const c of contexts) if (await ev(`!!document.querySelector(".hd-stage")`, c)) { frame = c; break; }
  if (!frame) await sleep(300);
}
check("card frame loaded", !!frame);
const st = () => ev(`(() => { const s = document.querySelector(".hd-stage"); return s ? { ...s.dataset } : null; })()`, frame);
const hd = (expr) => ev(`(() => { const h = document.querySelector(".hd-stage").hd; return ${expr}; })()`, frame);
for (let k = 0; k < 50 && (await st())?.ready !== "1"; k++) await sleep(200);
let s = await st();
check("assets loaded", s?.ready === "1");
check("the scribe's stall runs on the listen face", s?.game === "scribe" && s?.mode === "listen", `game=${s?.game} mode=${s?.mode}`);
const geo = async () => {
  const f = await ev(`(() => { const r = document.querySelector('iframe[title="card"]').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
  const c = await ev(`(() => { const r = document.querySelector(".hd-canvas").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, fit: document.body.classList.contains("hd-fit") }; })()`, frame);
  return { x: f.x + c.x, y: f.y + c.y, w: c.w, h: c.h, fit: c.fit };
};
if (!mobile) { await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({ block: "center" })`); await sleep(300); }
const g = await geo();
const SPACE = await hd(`({ W: h.W, H: h.H })`);
check("canvas has size and keeps its shape", g.w > 250 && g.h > 400 && Math.abs(g.w / g.h - 270 / (SPACE.H / 2)) < 0.01, `css ${Math.round(g.w)}x${Math.round(g.h)}, NH ${SPACE.H / 2}, fit ${g.fit}`);
const view = await hd(`h.view()`);
console.log(`encounter ${view.encounter?.id}, ${view.queue.length} prompts (${view.planned} planned), ${view.title}`);
await shot("title");
// FOLK=1: every villager in every mood, saved as folk.png, then stop
if (process.env.FOLK) {
  const url = await hd(`h.folk(${Number(process.env.FOLK) > 1 ? Number(process.env.FOLK) : 2})`);
  writeFileSync(`${OUT}/folk.png`, Buffer.from(url.split(",")[1], "base64"));
  chrome.kill(); process.exit(0);
}
const at = (lx, ly) => ({ x: g.x + (lx / SPACE.W) * g.w, y: g.y + (ly / SPACE.H) * g.h });
const down = async (p) => mobile
  ? send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p.x, y: p.y }] })
  : (await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y }), send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: 1 }));
const move = (p) => mobile ? send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p.x, y: p.y }] }) : send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y, button: "left", buttons: 1 });
const upEv = (p) => mobile ? send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) : send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", buttons: 0, clickCount: 1 });
const tap = async (lx, ly) => { const p = at(lx, ly); await down(p); await upEv(p); };
const drawStroke = async (pts, jitter = 1.2) => {
  const ox = (Math.random() - 0.5) * 6, oy = (Math.random() - 0.5) * 6;
  const P = pts.map(([x, y], i) => at(x + ox + Math.sin(i) * jitter, y + oy + Math.cos(i * 0.7) * jitter));
  await down(P[0]);
  for (const p of P.slice(1)) { await move(p); await sleep(8); }
  await upEv(P.at(-1));
  await sleep(60);
};
const button = (bid) => hd(`h.button(${JSON.stringify(bid)})`);
const waitWord = async (ms = 20000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const w = await hd(`h.word()`), p = (await st()).phase;
    if (p !== "play") return null;
    if (w) return w;
    await sleep(80);
  }
  return null;
};

// the gear opens the menu on the title (this game has no sage to pick); a tap elsewhere closes it
await tap(470, 22); await sleep(250);
const opened = (await st()).menu === "1";
await shot("menu");
await ev(`document.querySelector('.hd-meta-back').click()`, frame); await sleep(200);
check("the gear opens the menu and a tap closes it", opened && (await st()).menu === "" && (await st()).phase === "title");

if (process.env.SOUNDOFF) { await tap(520, 22); await sleep(150); check("the sound switch turns the sound off", (await st()).sound === ""); }
await tap(270, 600); await sleep(500);
check("a tap starts the run", (await st()).phase === "play", (await st()).phase);
await sleep(350); await shot("villager-comes");

let n = 0, wrongDone = false, replayDone = false, hintDone = false, clearDone = false, foldShots = false, lowShot = false, dotsTapped = 0;
let lastVillager = null, lastVoice = null;
const t0 = Date.now();
while (Date.now() - t0 < 360000) {
  s = await st();
  if (s.phase !== "play") break;
  const w = await waitWord();
  if (!w) { if ((await st()).phase !== "play") break; continue; }
  n++;
  if (!process.env.SOUNDOFF) {
    for (let k = 0; k < 100 && !(await hd(`h.word()`))?.heard; k++) await sleep(100);
    const v = await hd(`h.villager()`), said = await st();
    check("the villager's voice was played", !!v?.voice && said.voice === v.voice && said.said === w.w, `${v?.look}: expected ${v?.voice}, heard ${said.voice} (${said.said})`);
    if (lastVillager && v?.look !== lastVillager) check("consecutive villagers have different voices", v.voice !== lastVoice, `${lastVillager} → ${v.look}`);
    if (v) { lastVillager = v.look; lastVoice = v.voice; }
  }
  if (n === 1) {
    await sleep(250); await shot("dictating");
    for (let k = 0; k < 40 && !(await hd(`h.word()`))?.heard; k++) await sleep(100);
    check("the patience starts once the word has been said", (await hd(`h.word()`))?.heard === true);
  }
  if (PLAN === "lose" && n >= 2) {
    // let the villagers lose patience
    const h0 = Number((await st()).hearts);
    let last = await hd(`h.word()`);
    if (!lowShot && last) {
      for (let k = 0; k < 300; k++) { last = await hd(`h.word()`); if (!last || last.left / last.total < 0.2) break; await sleep(100); }
      await shot("patience-low"); lowShot = true;
      // a stroke started just before the time runs out: the sheet clears with the walk-off
      const ref = await hd(`h.ref()`);
      if (ref) await drawStroke(ref[0]);
    }
    for (let k = 0; k < 400 && Number((await st()).hearts) === h0 && (await st()).phase === "play"; k++) await sleep(100);
    await sleep(120); await shot(`walked-off-${h0}`);
    check(`out of patience costs a heart (${h0} left before)`, Number((await st()).hearts) === h0 - 1, `hearts ${h0} → ${(await st()).hearts}`);
    check("the sheet clears when the villager walks off", (await st()).strokes === "0");
    continue;
  }
  if (n === 2 && !replayDone) {
    // tapping the villager says the word again
    const quiet = async () => { for (let k = 0; k < 40 && (await hd(`h.state()`)).busy; k++) await sleep(100); };
    await quiet();
    const r0 = (await hd(`h.state()`)).replays, v = await hd(`h.villager()`);
    await tap(v.x, v.y); await sleep(200);
    const r1 = (await hd(`h.state()`)).replays;
    await quiet();
    // on a desktop, Space does it
    if (mobile) { const a = await button("again"); await tap(a.x, a.y); }
    else { await send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", text: " " }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space" }); }
    await sleep(200);
    const r2 = (await hd(`h.state()`)).replays;
    check("tapping the villager or AGAIN plays the word again", r1 === r0 + 1 && r2 === r1 + 1, `${r0} → ${r1} → ${r2}`);
    replayDone = true;
  }
  let ref = await hd(`h.ref()`);
  if (!ref) { await sleep(100); continue; }
  const dir = (q) => { const dx = q.at(-1)[0] - q[0][0], dy = q.at(-1)[1] - q[0][1], d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; };
  let from = 0;
  if (!wrongDone) {
    const d0 = dir(ref[0]), wi = ref.findIndex((q, j) => j > 0 && d0[0] * dir(q)[0] + d0[1] * dir(q)[1] < 0.3);
    if (wi > 0) {
      await drawStroke(ref[wi]); await sleep(120);
      const after = await st();
      await shot("wrong-stroke");
      if (after.strokes === "1") {
        await drawStroke(ref[0]);
        check("a wrong first stroke is replaced by the right one", (await st()).strokes === "1");
        from = 1;
      } else check("a wrong stroke is rejected", after.strokes === "0");
      wrongDone = true;
    }
  }
  if (n === 3 && !hintDone) {
    if (mobile) { const b = await button("hint"); await tap(b.x, b.y); }
    else { await send("Input.dispatchKeyEvent", { type: "keyDown", key: "h", code: "KeyH", text: "h" }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "h", code: "KeyH" }); }
    await sleep(450);
    await shot("hint");
    check("the hint button marks the word as hinted", (await hd(`h.state()`)).hinted === 1);
    hintDone = true;
  }
  if (n === 4 && !clearDone && ref.length >= 2) {
    await drawStroke(ref[0]);
    const mid = await st();
    // on a desktop, Backspace takes the stroke back
    if (mobile) { const b = await button("clear"); await tap(b.x, b.y); }
    else { await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Backspace", code: "Backspace" }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace" }); }
    await sleep(150);
    check(mobile ? "CLEAR empties the sheet" : "Backspace takes a stroke back", mid.strokes === "1" && (await st()).strokes === "0", `${mid.strokes} → ${(await st()).strokes}`);
    clearDone = true; from = 0;
  }
  const wordBefore = await hd(`h.villager()`);
  for (let i = from; i < ref.length; i++) {
    if (process.env.DOTS && n > 4) {
      const xs = ref[i].map((p) => p[0]), ys = ref[i].map((p) => p[1]);
      if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 58) {
        const q = at(...ref[i][Math.floor(ref[i].length / 4)]);
        await down(q); await upEv(q); await sleep(60); dotsTapped++;
        continue;
      }
    }
    if (n === 1 && i === ref.length - 1) {
      // hold the pen half way through the last stroke
      const P = ref[i].map(([x, y]) => at(x, y)), half = Math.floor(P.length / 2);
      await down(P[0]); for (const p of P.slice(1, half)) { await move(p); await sleep(10); }
      await sleep(200); await shot("writing");
      for (const p of P.slice(half)) { await move(p); await sleep(10); }
      await upEv(P.at(-1)); await sleep(30);
      await shot("morph"); await sleep(200); await shot("flying"); await sleep(450); await shot("landed");
      continue;
    }
    await drawStroke(ref[i]);
  }
  await sleep(120);
  // PEEK=n: stop after n words (a quick look at the screen)
  if (process.env.PEEK && n >= Number(process.env.PEEK)) { await sleep(1500); await shot("peek"); writeFileSync(`${OUT}/log.txt`, log.join("\n") + "\n"); console.log(errors.length ? `errors: ${errors.join(" | ")}` : "no errors"); chrome.kill(); process.exit(0); }
  const after = await st();
  if (after.unit && after.unit === w.c && after.phase === "play") check(`wrote ${w.c}`, false, `strokes=${after.strokes}`);
  if (PLAN === "lose") continue;
  // the letter's last word: the fold and the hand-over
  if (!foldShots && wordBefore && wordBefore.words === wordBefore.of) {
    for (let k = 0; k < 40 && !(await hd(`h.state()`)).fold; k++) await sleep(100);
    for (let k = 0; k < 6; k++) { await shot(`fold-${k}`); await sleep(230); }
    foldShots = true;
  }
}
s = await st();
const a = await hd(`h.answer()`);
if (PLAN === "lose") check("three villagers walking off end the run", s.hearts === "0" && ["over", "done", "result"].includes(s.phase), `hearts ${s.hearts}, phase ${s.phase}`);
else {
  check("every word written, the run is won", ["won", "done", "result"].includes(s.phase), `phase ${s.phase}, written ${s.sealed}, hearts ${s.hearts}`);
  check("letters were folded and handed over", (await hd(`h.state()`)).letters >= 1, `${(await hd(`h.state()`)).letters} letters`);
}
check("the log has grade.js's shape", a.mode === "listen" && a.log.every((e) => e.length === 5 && typeof e[0] === "string" && Array.from(e[0]).length === 1 && [0, 1, 2].includes(e[4])), JSON.stringify(a.log.slice(0, 4)));
await sleep(700); await shot("ending");
for (let k = 0; k < 60 && (await st()).phase !== "result"; k++) await sleep(250);
s = await st();
check("the result screen comes", s.phase === "result", s.phase);
check("the new result shows coins", await ev(`!document.querySelector('.hd-meta-reward').hidden && /\\+\\d+ 铜钱/.test(document.querySelector('.hd-meta-reward').textContent)`, frame));
await sleep(400); await shot("result");
// grade.js, unchanged, on the same answer and view
const grade = new Function("view", "answer", readFileSync(new URL("../src/grade.js", import.meta.url), "utf8"));
const final = await hd(`h.answer()`), R = await hd(`h.result()`), mine = grade(view, final);
check("Etude graded it like grade.js does here", R && Math.abs(R.score - mine.score) < 1e-9, `shown ${R?.score?.toFixed(3)}, grade.js ${mine.score.toFixed(3)}, ${final.log.length} logged, ${final.letters} letters`);
if (PLAN === "lose") check("what got you is a character of the run", !!final.died && !!R?.died, `died ${final.died}`);
const chips = (await hd(`h.buttons()`)).filter((b) => String(b.id).startsWith("res:"));
check("the result's characters can be tapped", chips.length >= 1, chips.map((c) => c.id).join(" "));
if (chips[0]) { await tap(chips[0].x, chips[0].y); await sleep(300); await shot("result-pick"); }
let res = null;
for (const c of contexts) { const r = await ev(`(() => { const k = document.querySelector(".hd-sealed"); return k && k.textContent ? { sealed: k.textContent, clean: document.querySelector(".hd-clean").textContent } : null; })()`, c); if (r) { res = r; break; } }
check("the HTML result is filled from the grade", !!res && res.sealed === String(final.log.length), JSON.stringify(res));
const outer = await ev(`document.body.innerText`);
check("Next / Go again offered", /Go again|Next/.test(outer));
if (process.env.DOTS) check("small strokes tapped as dots", dotsTapped > 0, `${dotsTapped} dots`);
check("no console errors", !errors.length, errors.join(" | "));
writeFileSync(`${OUT}/log.txt`, log.join("\n") + "\n");
chrome.kill();
process.exit(log.some((line) => line.startsWith("FAIL")) ? 1 : 0);
