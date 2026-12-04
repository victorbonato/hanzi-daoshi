// Plays Hanzi Daoshi for real in headless Chromium against a running Etude: starts a run, makes one
// mistake on purpose, then writes characters stroke by stroke (or draws tones) with mouse drags (touch
// on phones), and either seals every demon or stops and lets them through. Reads back the result screen.
//   [DECK=...] [FILTER=...] node tools/play.mjs <base-url> <outdir> <width> <write|tones|read|listen> <all|N>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const [BASE, OUT, WIDTH = "1280", MODE = "write", COUNT = "all"] = process.argv.slice(2);
const WRITE = MODE === "write" || MODE === "listen"; // modes played by writing strokes
const width = Number(WIDTH), mobile = width < 700, want = COUNT === "all" ? Infinity : Number(COUNT);
mkdirSync(OUT, { recursive: true });
mkdirSync(process.env.TMPDIR ?? `${process.cwd()}/.scratch`, { recursive: true });
const port = 10000 + Math.floor(Math.random() * 20000);
const chrome = spawn("chromium", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TMPDIR ?? `${process.cwd()}/.scratch`}/hd-prof-${process.pid}`, "--no-first-run", "--hide-scrollbars", "--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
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
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, "base64")); };
const log = [];
const check = (label, ok, extra = "") => log.push(`${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`);

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height: Number(process.env.HEIGHT) || (mobile ? 844 : 800), deviceScaleFactor: 2, mobile });
if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
// FILTER narrows the cards further, such as tag:boss::1 or tag:tower.
const q = new URLSearchParams({ deck: process.env.DECK ?? "Hanzi Daoshi Pixel", q: `face:${MODE}${process.env.FILTER ? " " + process.env.FILTER : ""}`, ahead: "1" });
await send("Page.navigate", { url: `${BASE}/study?${q}` });
await sleep(3500);

let frame = null;
for (let k = 0; k < 25 && !frame; k++) {
  for (const c of contexts) if (await ev(`!!document.querySelector(".hd-stage")`, c)) { frame = c; break; }
  if (!frame) await sleep(300);
}
check("card frame loaded", !!frame);
const st = () => ev(`(() => { const s = document.querySelector(".hd-stage"); return s ? { ...s.dataset } : null; })()`, frame);
for (let k = 0; k < 40 && (await st())?.ready !== "1"; k++) await sleep(200);
check("assets loaded", (await st())?.ready === "1");
check(`mode is ${MODE}`, (await st())?.mode === MODE, (await st())?.mode);
check("typing in an input does not start the game", await ev(`(() => { const el = document.createElement('input'); document.body.append(el); const e = new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true }); el.dispatchEvent(e); el.remove(); return !e.defaultPrevented && document.querySelector('.hd-stage').dataset.phase === 'title'; })()`, frame));
const geo = async () => {
  const f = await ev(`(() => { const r = document.querySelector('iframe[title="card"]').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
  const c = await ev(`(() => { const r = document.querySelector(".hd-canvas").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`, frame);
  return { x: f.x + c.x, y: f.y + c.y, w: c.w, h: c.h };
};
await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({ block: "center" })`);
await sleep(400);
const g = await geo();
check("canvas has size", g.w > 250 && g.h > 300, `${Math.round(g.w)}x${Math.round(g.h)}`);
await shot("1-title");
// The card's own coordinate space (540 wide; 720 or 960 tall depending on the layout).
const SPACE = (await ev(`(() => { const h = document.querySelector(".hd-stage").hd; return h ? { W: h.W, H: h.H } : null; })()`, frame)) ?? { W: 540, H: 720 };
const at = (lx, ly) => ({ x: g.x + (lx / SPACE.W) * g.w, y: g.y + (ly / SPACE.H) * g.h });
const down = async (p) => mobile
  ? send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p.x, y: p.y }] })
  : (await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y }), send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: 1 }));
const move = (p) => mobile
  ? send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p.x, y: p.y }] })
  : send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y, button: "left", buttons: 1 });
const upEv = (p) => mobile
  ? send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] })
  : send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", buttons: 0, clickCount: 1 });
const tap = async (lx, ly) => { const p = at(lx, ly); await down(p); await upEv(p); };
const drawStroke = async (pts, jitter = 1.2) => {
  const ox = (Math.random() - 0.5) * 6, oy = (Math.random() - 0.5) * 6;
  const P = pts.map(([x, y], i) => at(x + ox + Math.sin(i) * jitter, y + oy + Math.cos(i * 0.7) * jitter));
  await down(P[0]);
  for (const p of P.slice(1)) { await move(p); await sleep(8); }
  await upEv(P[P.length - 1]);
  await sleep(60);
};
// A tone contour, drawn on the talisman paper.
const TONES = { 1: [[0, 0.3], [1, 0.3]], 2: [[0, 0.85], [1, 0.1]], 3: [[0, 0.45], [0.45, 0.95], [1, 0.15]], 4: [[0, 0.1], [1, 0.9]] };
const drawTone = async (tone) => {
  if (tone === 5) return tap(270, 380);
  const base = TONES[tone], pts = [];
  for (let i = 0; i + 1 < base.length; i++) for (let k = 0; k < 8; k++) { const u = k / 8; pts.push([base[i][0] + (base[i + 1][0] - base[i][0]) * u, base[i][1] + (base[i + 1][1] - base[i][1]) * u]); }
  pts.push(base.at(-1));
  await drawStroke(pts.map(([x, y]) => [170 + x * 200, 300 + y * 120]));
};

await tap(270, 400); await sleep(600);
let s = await st();
check("tap starts the game", s?.phase === "play", s?.phase);
if (process.env.HINT) {
  // Press H as soon as a demon waits: shots right away, then while the hint plays.
  for (let k = 0; k < 40 && !(await st()).unit; k++) await sleep(150);
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "h", code: "KeyH", text: "h" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "h", code: "KeyH" });
  for (const ms of [60, 250, 500, 900]) { await sleep(ms === 60 ? 60 : ms - [60, 250, 500, 900][[60, 250, 500, 900].indexOf(ms) - 1]); await shot(`hint-${ms}`); }
}
let dotsTapped = 0;
let wrongDone = false, midShot = false, sealShot = false, squareDone = false, clearDone = false;
const t0 = Date.now();
while (Number((await st()).sealed) < want && Date.now() - t0 < 240000) {
  s = await st();
  if (s.phase !== "play") break;
  const unit = s.unit;
  if (!unit) { await sleep(100); continue; }
  if (WRITE) {
    const ref = await ev(`document.querySelector(".hd-stage").hd.ref()`, frame);
    if (!ref) { await sleep(100); continue; }
    // A later stroke that heads another way than stroke 1: drawn first, it can't pass for stroke 1.
    const dir = (s) => { const dx = s.at(-1)[0] - s[0][0], dy = s.at(-1)[1] - s[0][1], d = Math.hypot(dx, dy) || 1; return [dx / d, dy / d]; };
    const d0 = dir(ref[0]);
    const wrongIdx = ref.findIndex((s, j) => j > 0 && d0[0] * dir(s)[0] + d0[1] * dir(s)[1] < 0.3);
    let from = 0;
    if (!wrongDone && wrongIdx > 0) {
      await drawStroke(ref[wrongIdx]);
      const after = await st();
      await sleep(120); await shot("2-wrong");
      if (after.strokes === "1") {
        // A short first stroke fixes no scale, so any first stroke passes for now: the real stroke 1 must replace it.
        await drawStroke(ref[0]);
        const fixed = await st();
        check("wrong order replaced by the right stroke", fixed.strokes === "1" && fixed.unit === unit, `strokes=${fixed.strokes}`);
        from = 1;
      } else check("wrong order rejected", after.strokes === "0" && after.unit === unit, `strokes=${after.strokes}`);
      wrongDone = true;
    }
    for (let i = from; i < ref.length; i++) {
      // DOTS=1: a character's small strokes (a dot or a tick) jabbed as a tap, the way a finger does
      if (process.env.DOTS) {
        const xs = ref[i].map((p) => p[0]), ys = ref[i].map((p) => p[1]);
        if (Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < 58) {
          const q = at(...ref[i][Math.floor(ref[i].length / 4)]);
          await down(q); await upEv(q); await sleep(60); dotsTapped++;
          continue;
        }
      }
      if (!midShot && i === ref.length - 1) {
        // Hold the pen half way through the last stroke: the hand should be mid-move.
        const P = ref[i].map(([x, y]) => at(x, y)), half = Math.floor(P.length / 2);
        await down(P[0]); for (const p of P.slice(1, half)) { await move(p); await sleep(10); }
        await sleep(250); await shot("3-writing"); midShot = true;
        for (const p of P.slice(half)) { await move(p); await sleep(10); }
        await upEv(P.at(-1)); await sleep(60);
        continue;
      }
      await drawStroke(ref[i]);
    }
    // The finished character sliding into the model one (pixel edition).
    if (!sealShot) { await shot("4a-morph"); await sleep(140); await shot("4b-morph"); }
  } else if (MODE === "read") {
    const opts = await ev(`document.querySelector(".hd-stage").hd.options()`, frame);
    if (!opts) { await sleep(100); continue; }
    if (!wrongDone) {
      const bad = opts.find((o) => !o.ok && !o.out);
      if (bad) {
        await tap(bad.x, bad.y); await sleep(150);
        const after = await st();
        check("wrong reading rejected", after.unit === unit && after.sealed === s.sealed, `sealed=${after.sealed}`);
        await shot("2-wrong");
        wrongDone = true;
      }
    }
    const right = opts.find((o) => o.ok);
    if (!midShot) { await shot("3-reading"); midShot = true; }
    await tap(right.x, right.y);
  } else {
    const want0 = await ev(`document.querySelector(".hd-stage").hd.tones()`, frame);
    if (!wrongDone && want0?.length) {
      const wrong = [1, 2, 3, 4].find((x) => !want0.includes(x));
      await drawTone(wrong);
      const after = await st();
      check("wrong tone rejected", after.strokes === "0" && after.unit === unit, `syllable=${after.strokes}`);
      await sleep(120); await shot("2-wrong");
      wrongDone = true;
    }
    for (let k = 0; k < 6; k++) {
      const now = await st();
      if (now.unit !== unit || now.phase !== "play") break;
      const w = await ev(`document.querySelector(".hd-stage").hd.tones()`, frame);
      if (!w?.length) break;
      await drawTone(w[0]);
      if (!midShot) { await shot("3-tones"); midShot = true; }
    }
  }
  await sleep(150);
  if (WRITE && process.env.CLEAR_AT && !clearDone) {
    const ref = await ev(`document.querySelector(".hd-stage").hd.ref()`, frame);
    if (ref?.length >= 2) {
      await drawStroke(ref[0]);
      const mid = await st();
      const [cx, cy] = process.env.CLEAR_AT.split(",").map(Number);
      await tap(cx, cy); await sleep(150);
      const after = await st();
      check("the clear button empties the slate", Number(mid.strokes) >= 1 && after.strokes === "0", `before=${mid.strokes} after=${after.strokes}`);
      await shot("3c-cleared");
      clearDone = true;
    }
  }
  if (WRITE && !squareDone) {
    if (SPACE.H > 720) {
      // The new layout: the gear opens the sage picker; choosing one changes the sage.
      const before = (await st()).hero;
      await tap(470, 22); await sleep(200);
      const opened = (await st()).menu === "1";
      await shot("3b-menu");
      // a sage other than the current one: the first, or the second if the first is chosen
      await ev(`[...document.querySelectorAll('.hd-meta-wide')].find(b => b.textContent.includes('CHOOSE SAGE')).click()`, frame);
      await ev(`[...document.querySelectorAll('.hd-shop-row')].find(r => r.textContent.includes(${JSON.stringify(before === "1-child-monk" ? "Ribbon Sage" : "Child Monk")})).querySelector('button').click()`, frame);
      await ev(`document.querySelector('.hd-meta-back').click()`, frame);
      await ev(`document.querySelector('.hd-meta-back').click()`, frame);
      await sleep(150);
      const now = await st();
      check("the gear opens the sage picker, which changes the sage", opened && now.menu !== "1" && now.hero && now.hero !== before, `${before} → ${now.hero}`);
    } else {
      await tap(540 - 116, 23); await sleep(200); await shot("3b-square-off");
      const off = await st();
      await tap(540 - 116, 23); await sleep(150);
      check("writing square toggles from the top bar", off.phase === "play", off.phase);
    }
    squareDone = true;
  }
  const after = await st();
  if (after.unit === unit && after.phase === "play" && Number(after.sealed) === Number(s.sealed)) check(`sealed ${unit}`, false, `strokes=${after.strokes}`);
  if (!sealShot) { await sleep(420); await shot("4-talisman"); sealShot = true; }
  await sleep(500);
}
s = await st();
if (MODE === "write" || MODE === "read") check("the word is spoken once the answer is right", !!s.said, `last said: ${s.said || "nothing"}`);
check(COUNT === "all" ? "sealed every demon" : `sealed ${want}`, COUNT === "all" ? ["won", "done", "result"].includes(s.phase) : Number(s.sealed) >= want, `sealed=${s.sealed} hearts=${s.hearts} phase=${s.phase}${s.wards ? ` wards broken=${s.wards}` : ""}`);
await shot("5-playing");
// With qi full (five clean characters in a row), Q calls the thunder.
if (process.env.THUNDER && (await st())?.phase === "play" && (await st()).qi === "5") {
  const q0 = (await st()).qi;
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "q", code: "KeyQ", text: "q" });
  await send("Input.dispatchKeyEvent", { type: "keyUp", key: "q", code: "KeyQ" });
  await sleep(120); await shot("5b-thunder");
  const q1 = (await st()).qi;
  check("thunder spends a full qi meter", q0 === "5" && q1 === "0", `qi ${q0} → ${q1}`);
}
// Start a character, then let its demon attack: the slate should clear by itself.
if (process.env.ATTACK_CLEAR && WRITE && (await st())?.phase === "play") {
  const ref = await ev(`document.querySelector(".hd-stage").hd.ref()`, frame);
  if (ref?.length >= 2) {
    await drawStroke(ref[0]);
    const h0 = Number((await st()).hearts), s0 = Number((await st()).strokes);
    let s1 = await st();
    for (let k = 0; k < 120 && Number(s1.hearts) === h0 && s1.phase === "play"; k++) { await sleep(250); s1 = await st(); }
    check("an attack clears a half-written character", s0 >= 1 && s1.strokes === "0", `strokes before=${s0}, after the attack=${s1.strokes}, hearts ${h0}→${s1.hearts}`);
  }
}
const t1 = Date.now();
let closeShot = false, walkShot = false;
while ((await st())?.phase === "play" && Date.now() - t1 < 150000) {
  const n = Number((await st()).nearest);
  if (!walkShot && n && n < 3.6 && n > 2.6) { for (let k = 0; k < 8; k++) { await shot(`6-walk-${k}`); await sleep(70); } walkShot = true; }
  if (!closeShot && n && n < 2.2) { for (let k = 0; k < 4; k++) { await shot(`6-close-${k}`); await sleep(120); } closeShot = true; }
  await sleep(200);
}
await sleep(900);
await shot("7-end");
const t2 = Date.now();
let res = null;
while (Date.now() - t2 < 9000) {
  for (const c of contexts) {
    const r = await ev(`(() => { const k = document.querySelector(".hd-sealed"); return k && k.textContent ? { sealed: k.textContent, per: document.querySelector(".hd-per").textContent, clean: document.querySelector(".hd-clean").textContent, enc: document.querySelector(".hd-enc").textContent, hard: document.querySelector(".hd-hard").textContent } : null; })()`, c);
    if (r) { res = r; break; }
  }
  if (res) break;
  await sleep(300);
}
check("result screen shows the run", !!res && Number(res.sealed) === Number((await st())?.sealed ?? s.sealed), JSON.stringify(res));
const outer = await ev(`document.body.innerText`);
check("no generic verdict", !/Not quite|Correct\b/.test(outer));
check("no rating buttons", !/\bAgain\b|\bEasy\b/.test(outer) && /Go again|Next/.test(outer), outer.match(/Go again|Next|Again|Easy/g)?.join(","));
await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({ block: "start" })`);
await sleep(300);
await shot("8-result");
check("the new result shows coins", await ev(`!document.querySelector('.hd-meta-reward').hidden && /\\+\\d+ 铜钱/.test(document.querySelector('.hd-meta-reward').textContent)`, frame));
await ev(`document.querySelector('.hd-meta-result-book').click()`, frame); await sleep(300);
check("the result book opens", await ev(`!document.querySelector('.hd-meta').hidden && !!document.querySelector('.hd-book-grid')`, frame));
await shot("9-result-book");
await ev(`document.querySelector('.hd-meta-back').click()`, frame); await sleep(150);
if (process.env.DOTS) check("small strokes tapped as dots", dotsTapped > 0, `${dotsTapped} dots`);
check("no console errors", !errors.length, errors.join(" | "));
writeFileSync(`${OUT}/log.txt`, log.join("\n") + "\n");
console.log(log.join("\n"));
chrome.kill();
process.exit(log.some((line) => line.startsWith("FAIL ")) ? 1 : 0);
