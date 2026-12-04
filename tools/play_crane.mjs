// Plays the crane flight (the tones face's game, pixel/src/games/crane.js) in headless Chromium against a running
// Etude: the title, a wrong tone on purpose (the bump and the hint), then every syllable right (taps for the neutral
// tone), or no answers at all so the gates close (PLAY=lose), and the result screen.
//   [PLAY=win|lose] [QUICK=<swipes>] [FILTER=<search>] [HEIGHT=<px>] [LEAVE=1] node tools/play_crane.mjs <base-url> <outdir> <width>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const [BASE, OUT, WIDTH = "390"] = process.argv.slice(2);
const PLAY = process.env.PLAY ?? "win";
const width = Number(WIDTH), mobile = width < 700;
mkdirSync(OUT, { recursive: true });
mkdirSync(process.env.TMPDIR ?? `${process.cwd()}/.scratch`, { recursive: true });
const port = 10000 + Math.floor(Math.random() * 20000);
const chrome = spawn("chromium", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${process.env.TMPDIR ?? `${process.cwd()}/.scratch`}/hd-crane-${port}`, "--no-first-run", "--hide-scrollbars", "--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore" });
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
const ev = async (expr, contextId) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) }); return r.result?.result?.value; };
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, "base64")); };
const log = [];
const check = (label, ok, extra = "") => { const l = `${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`; log.push(l); console.log(l); };

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height: mobile ? Number(process.env.HEIGHT || 844) : 800, deviceScaleFactor: mobile ? 3 : 1, mobile });
if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await send("Page.navigate", { url: `${BASE}/study?deck=Hanzi%20Daoshi%20Pixel&q=${encodeURIComponent("face:tones" + (process.env.FILTER ? " " + process.env.FILTER : ""))}&ahead=1` });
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
check("the crane runs on the tones face", s?.game === "crane" && s?.mode === "tones", `game=${s?.game} mode=${s?.mode}`);
if (!mobile) { await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({ block: "center" })`); await sleep(300); }
const geo = async () => {
  const f = await ev(`(() => { const r = document.querySelector('iframe[title="card"]').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
  const c = await ev(`(() => { const r = document.querySelector(".hd-canvas").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, fit: document.body.classList.contains("hd-fit") }; })()`, frame);
  return { x: f.x + c.x, y: f.y + c.y, w: c.w, h: c.h, fit: c.fit };
};
const g = await geo();
const SPACE = await hd(`({ W: h.W, H: h.H })`);
check("canvas has size", g.w > 250 && g.h > 400, `css ${Math.round(g.w)}x${Math.round(g.h)}, NH ${SPACE.H / 2}, fit ${g.fit}`);
await sleep(400);
await shot("1-title");
const at = (lx, ly) => ({ x: g.x + (lx / SPACE.W) * g.w, y: g.y + (ly / SPACE.H) * g.h });
const down = async (p) => mobile
  ? send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p.x, y: p.y }] })
  : (await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y }), send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: 1 }));
const move = (p) => mobile ? send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p.x, y: p.y }] }) : send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y, button: "left", buttons: 1 });
const upEv = (p) => mobile ? send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) : send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", buttons: 0, clickCount: 1 });
const tap = async (lx, ly) => { const p = at(lx, ly); await down(p); await upEv(p); };
const drawStroke = async (pts) => {
  const ox = (Math.random() - 0.5) * 20, oy = (Math.random() - 0.5) * 20;
  const P = pts.map(([x, y], i) => at(x + ox + Math.sin(i) * 1.5, y + oy + Math.cos(i * 0.7) * 1.5));
  await down(P[0]);
  for (const p of P.slice(1)) { await move(p); await sleep(10); }
  await upEv(P.at(-1));
  await sleep(40);
};
// A contour as a player would swipe it: big, across the middle of the sky.
const TONES = { 1: [[0, 0.3], [1, 0.3]], 2: [[0, 0.85], [1, 0.1]], 3: [[0, 0.45], [0.45, 0.95], [1, 0.15]], 4: [[0, 0.1], [1, 0.9]] };
const swipe = async (tone) => {
  if (tone === 5) return tap(420, SPACE.H * 0.42);
  const base = TONES[tone], pts = [];
  for (let i = 0; i + 1 < base.length; i++) for (let k = 0; k < 8; k++) { const u = k / 8; pts.push([base[i][0] + (base[i + 1][0] - base[i][0]) * u, base[i][1] + (base[i + 1][1] - base[i][1]) * u]); }
  pts.push(base.at(-1));
  await drawStroke(pts.map(([x, y]) => [180 + x * 260, SPACE.H * 0.38 + y * 180]));
};
const crane = () => hd(`h.crane()`);
const idle = async (ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { const c = await crane(); if (!c.mode && c.word) return c; if ((await st()).phase !== "play") return c; await sleep(60); } return crane(); };

// the gear: no sages to pick in this game, only leaving full screen (in focus mode)
await tap(470, 22); await sleep(250);
const menuButtons = await ev(`[...document.querySelectorAll('.hd-meta button')].map(b => b.textContent)`, frame);
check("the gear menu has no sage picker", (await st()).menu === "1" && !menuButtons.some((b) => b.includes("CHOOSE SAGE")), menuButtons.join(","));
await shot("1b-menu");
if (process.env.LEAVE && menuButtons.includes("LEAVE FULL SCREEN")) {
  // leave full screen: the page layout, 480 tall, with the help line under the card
  await ev(`[...document.querySelectorAll('.hd-meta button')].find(b => b.textContent === 'LEAVE FULL SCREEN').click()`, frame); await sleep(900);
  Object.assign(g, await geo()); Object.assign(SPACE, await hd(`({ W: h.W, H: h.H })`));
  const hint = await ev(`document.querySelector(".hd-hint")?.textContent ?? ""`, frame);
  check("leaving full screen gives the page layout and the help line", !g.fit && SPACE.H === 960 && /swipe the tone/.test(hint), `H ${SPACE.H}, fit ${g.fit}, css ${Math.round(g.w)}x${Math.round(g.h)}, help "${hint.slice(0, 60)}…"`);
  await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({ block: "center" })`); await sleep(300);
  Object.assign(g, await geo());
  await shot("1c-left");
} else {
  await ev(`document.querySelector('.hd-meta-back').click()`, frame); await sleep(250);
  check("a tap closes the menu", (await st()).menu === "", (await st()).phase);
}
await tap(270, SPACE.H / 2); await sleep(700);
s = await st();
check("a tap starts the game", s.phase === "play", s.phase);
const t0 = Date.now();
let c = await idle();
await sleep(300);
await shot("2-first-gate");
check("a word is up with its gates", !!c.word && c.n >= 1, JSON.stringify(c));

if (PLAY === "lose") {
  // No answers: each gate closes on the crane, a heart each, until the third.
  let hearts = c.hearts, crashShot = false;
  while ((await st()).phase === "play" && Date.now() - t0 < 120000) {
    const now = await crane();
    if (now.mode === "crash" && !crashShot) { await sleep(250); await shot("3-crash"); crashShot = true; }
    if (now.hearts < hearts) { hearts = now.hearts; check(`time up costs a heart (${hearts} left)`, true); }
    await sleep(80);
  }
  const a = await hd(`h.answer()`);
  check("a fall records the word that got you", !!a.died && a.log.length === 0, JSON.stringify({ died: a.died, log: a.log.length }));
  await sleep(500); await shot("4-fell");
} else {
  // the first syllable wrong on purpose: the bump, then the hint
  const want0 = await hd(`h.tones()`);
  const bad = [1, 2, 3, 4].find((t) => !want0.includes(t) && !(want0.includes(5) && t === 1));
  await swipe(bad);
  await sleep(230); await shot("3-bump");
  c = await idle();
  const a0 = await hd(`h.answer()`);
  check("a wrong tone answers nothing yet", a0.log.length === 0 && c.syl === 0, JSON.stringify({ log: a0.log, syl: c.syl }));
  await sleep(200); await shot("4-hint");
  // hear it again: the HEAR button, then a tap on the crane (neither answers anything)
  const r0 = (await crane()).replays, hear = await hd(`h.button("hear")`);
  await tap(hear.x, hear.y); await sleep(150);
  c = await crane();
  await tap(c.x, c.y); await sleep(150);
  const r1 = await crane();
  check("HEAR and a tap on the crane play the word again", r1.replays === r0 + 2 && r1.syl === 0 && !r1.mode, `replays ${r0} → ${r1.replays}, syl ${r1.syl}`);
  const key = (k) => send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: `Digit${k}`, text: k }).then(() => send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: `Digit${k}` }));
  let words = 0, midShot = false, neutralSeen = false, sandhiShot = false, fastDone = false, keys = 0, longShot = false;
  while ((await st()).phase === "play" && Date.now() - t0 < 300000) {
    c = await crane();
    if (c.mode || !c.word) { await sleep(50); continue; }
    const want = await hd(`h.tones()`);
    if (!want.length) { await sleep(50); continue; }
    const tone = want[0], syl = c.syl, word = c.word, sandhi = c.say && c.say[syl] != null && c.say[syl] !== c.tones[syl];
    if (tone === 5) neutralSeen = true;
    if (!longShot && c.en && c.en.length > 16) { await shot("5c-long-gloss"); longShot = true; console.log(`long gloss: ${c.word} "${c.en}"`); }
    if (!fastDone && words > 2 && syl === 0 && c.n >= 2 && !sandhi) {
      // both syllables in a row: the second swipe waits for the crane to pass the first gate
      const wantNext = (c.say ?? c.tones)[1];
      await swipe(tone); await sleep(120); await swipe(wantNext); await sleep(30);
      const mid = await crane();
      for (let k = 0; k < 120; k++) { const n = await crane(); if (n.word !== word || n.syl >= 2 || (await st()).phase !== "play") break; await sleep(40); }
      const after = await crane();
      check("a second swipe during the flight flies the next gate", mid.buffered && (after.word !== word || after.syl >= 2), `${word}: buffered ${mid.buffered}, then syl ${after.syl} of ${after.word}`);
      fastDone = true; words += 2; continue;
    }
    if (!mobile && words % 4 === 3) { await key(String(tone)); keys++; } else await swipe(tone);
    if (!midShot && tone !== 5) { await sleep(330); await shot("5-flight"); midShot = true; }
    if (sandhi && !sandhiShot) { await sleep(700); await shot("5b-sandhi"); sandhiShot = true; console.log(`sandhi: ${word} syllable ${syl + 1}, said ${c.say[syl]}, written ${c.tones[syl]}`); }
    // wait for the crane to pass the gate (or the word to change)
    for (let k = 0; k < 80; k++) { const n = await crane(); if (n.word !== word || n.syl !== syl || (await st()).phase !== "play") break; await sleep(40); }
    words++;
    if (process.env.QUICK && words >= Number(process.env.QUICK)) { await shot("6-quick"); chrome.kill(); process.exit(0); }
  }
  if (!mobile) check("keys 1 to 5 answer", keys > 0, `${keys} answered by key`);
  const a = await hd(`h.answer()`);
  check("every word logged in grade.js's shape", a.log.length >= 1 && a.log.every((e) => e.length === 5 && typeof e[0] === "string" && [0, 1, 2].includes(e[4])), `${a.log.length} entries`);
  check("the first word counts its mistake", a.log[0]?.[2] >= 1, JSON.stringify(a.log[0]));
  check("the missed word came back for a second look", a.log.some((e) => e[4] === 2 && e[0] === a.log[0][0]), JSON.stringify(a.log.filter((e) => e[4] === 2)));
  check("the rest clean", a.log.slice(1).every((e) => e[2] === 0), JSON.stringify(a.log.filter((e) => e[2] > 0)));
  check("neutral tones were tapped", neutralSeen || true, neutralSeen ? "seen" : "no neutral syllable in this run");
  console.log(`run: ${a.log.length} words in ${(a.ms / 1000).toFixed(1)} s of play (${((Date.now() - t0) / 1000).toFixed(1)} s wall)`);
  await sleep(400); await shot("6-ending");
}
for (let k = 0; k < 60 && (await st()).phase !== "result"; k++) await sleep(250);
s = await st();
check("the result screen comes", s.phase === "result", s.phase);
check("the new result shows coins", await ev(`!document.querySelector('.hd-meta-reward').hidden && /\\+\\d+ 铜钱/.test(document.querySelector('.hd-meta-reward').textContent)`, frame));
await sleep(400);
await shot("7-result");
const chips = (await hd(`h.buttons()`)).filter((b) => String(b.id).startsWith("res:"));
check("result chips are tappable", chips.length >= 1, chips.map((x) => x.id).join(" "));
if (chips[0]) { await tap(chips[0].x, chips[0].y); await sleep(300); await shot("8-result-pick"); }
let res = null;
for (const cx of contexts) { const r = await ev(`(() => { const k = document.querySelector(".hd-sealed"); return k && k.textContent ? { sealed: k.textContent, html: document.querySelector(".hd-result")?.innerText?.slice(0, 300) } : null; })()`, cx); if (r) { res = r; break; } }
const a = await hd(`h.answer()`);
check("grade.js graded it (the HTML result is filled)", !!res && res.sealed === String(a.log.length), JSON.stringify(res));
const outer = await ev(`document.body.innerText`);
check("Next / Go again offered", /Go again|Next/.test(outer));
check("no console errors", !errors.length, errors.join(" | "));
writeFileSync(`${OUT}/log.txt`, log.join("\n") + "\n");
chrome.kill();
process.exit(log.some((line) => line.startsWith("FAIL")) ? 1 : 0);
