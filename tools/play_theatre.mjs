// Plays a whole act of the shadow theatre (the write face, pixel/src/games/theatre.js) in headless Chromium: the title,
// every beat (sung lines, obstacles, the river demon's seals), the curtain call and the result screen, with checks and
// a screenshot of each kind of moment. Needs a collection served with the pack (see pixel/src/games/README.md); a stage's
// write card waits for its lesson (leadFaces), so suspend that stage's learn card there first (etude card suspend).
//   node tools/play_theatre.mjs <base url> <outdir> <width> [face query, default "write tag:stage::13"]
// On the way it makes the mistakes the act must handle: a wrong pick on the first obstacle, a wrong stroke after two
// good ones (the lamp loses a flame), and a hint (?) on a later character; those come back as the demon's seals.
// HEIGHT sets a phone's height (default 844); FAST=1 taps through the after-moments once they've been seen. LOSE=1 plays
// a wrong stroke on every character instead, until the lamp goes out and the curtain falls. PLAY_TIMEOUT_MS sets the run limit.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [BASE, OUT, WIDTH = "390", FACE = "write tag:stage::13"] = process.argv.slice(2);
const width = Number(WIDTH), mobile = width < 700;
const lineOnly = /(?:^|\s)tag:stage::03(?:\s|$)/.test(FACE);
mkdirSync(OUT, { recursive: true });
const probe = createServer(); await new Promise((r) => probe.listen(0, "127.0.0.1", r));
const port = probe.address().port; await new Promise((r) => probe.close(r));
const profile = mkdtempSync(join(tmpdir(), "hd-theatre-"));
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
const ev = async (expr, contextId) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) }); if (r.result?.exceptionDetails) return { __err: r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text }; return r.result?.result?.value; };
const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(`${OUT}/${name}.png`, Buffer.from(r.result.data, "base64")); };
const log = [];
const check = (label, ok, extra = "") => { const l = `${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`; log.push(l); console.log(l); };

await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height: mobile ? Number(process.env.HEIGHT) || 844 : 800, deviceScaleFactor: mobile ? 3 : 1, mobile });
if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
await send("Page.navigate", { url: `${BASE}/study?deck=Hanzi%20Daoshi%20Pixel&q=${encodeURIComponent(`face:${FACE}`)}&ahead=1` });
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
check("the theatre runs on the write face", s?.game === "theatre" && s?.mode === "write", `game=${s?.game} mode=${s?.mode}`);
const geo = async () => {
  const f = await ev(`(() => { const r = document.querySelector('iframe[title="card"]').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
  const c = await ev(`(() => { const r = document.querySelector(".hd-canvas").getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, fit: document.body.classList.contains("hd-fit") }; })()`, frame);
  return { x: f.x + c.x, y: f.y + c.y, w: c.w, h: c.h, fit: c.fit };
};
if (!mobile) { await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({ block: "center" })`); await sleep(300); }
const g = await geo();
const SPACE = await hd(`({ W: h.W, H: h.H })`);
check("canvas has size", g.w > 250 && g.h > 400, `css ${Math.round(g.w)}x${Math.round(g.h)}, NH ${SPACE.H / 2}, fit ${g.fit}`);
const at = (lx, ly) => ({ x: g.x + (lx / SPACE.W) * g.w, y: g.y + (ly / SPACE.H) * g.h });
const down = async (p) => mobile
  ? send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: p.x, y: p.y }] })
  : (await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y }), send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", buttons: 1, clickCount: 1 }));
const move = (p) => mobile ? send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: p.x, y: p.y }] }) : send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y, button: "left", buttons: 1 });
const upEv = (p) => mobile ? send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }) : send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", buttons: 0, clickCount: 1 });
const tap = async (lx, ly) => { const p = at(lx, ly); await down(p); await upEv(p); };
const drawStroke = async (pts) => { const step = process.env.FAST ? 2 : 1, points = pts.filter((_, i) => i % step === 0); if (points.at(-1) !== pts.at(-1)) points.push(pts.at(-1)); const P = points.map(([x, y]) => at(x, y)); await down(P[0]); for (const p of P.slice(1)) { await move(p); await sleep(process.env.FAST ? 2 : 6); } await upEv(P.at(-1)); await sleep(process.env.FAST ? 30 : 60); };
const press = async (bid) => { const b = await hd(`h.button(${JSON.stringify(bid)})`); if (!b) return false; await tap(b.x, b.y); await sleep(150); return true; };
const T = () => hd(`h.theatre()`);
const waitFor = async (fn, ms = 8000) => { const t0 = Date.now(); let v; while (Date.now() - t0 < ms) { v = await T(); if (fn(v)) return v; await sleep(80); } return v; };

await sleep(400);
await shot("01-title");
await tap(270, SPACE.H / 2); await sleep(500);
s = await st();
check("a tap raises the curtain", s.phase === "play", s.phase);
await sleep(500); await shot("02-curtain");

const seen = { line: 0, ob: 0, seal: 0 }, shots = new Set(), effects = new Set(), scenes = new Set(), whoSeen = new Set();
let wrongPickDone = false, wrongStrokeDone = !!process.env.LOSE, hintDone = !!process.env.LOSE, lampAfterWrong = null, hintedChar = null, wrongChar = null, pickedChar = null, songWaitChecked = false, songStopChecked = false;
let lastKey = "", since = Date.now();
const t0 = Date.now();
const once = async (name) => { if (shots.has(name)) return; shots.add(name); await shot(name); };
while (Date.now() - t0 < (Number(process.env.PLAY_TIMEOUT_MS) || 600000)) {
  s = await st();
  if (s.phase !== "play") break;
  const th = await T();
  if (!th || !th.beat) { await sleep(80); continue; }
  const key = `${th.beat}:${th.step}:${th.c}:${th.done}:${th.strokes}:${th.retry}`;
  if (key !== lastKey) { lastKey = key; since = Date.now(); }
  else if (Date.now() - since > 20000) { check("no beat gets stuck", false, JSON.stringify(th)); break; }
  if (th.scene) scenes.add(th.scene);
  if (th.step === "pick") {
    seen.ob++;
    await waitFor((v) => v.step !== "pick" || (v.diamonds && v.diamonds.every((d) => d.out || d.at)), 2500);
    const v = await T();
    if (v.step !== "pick") continue;
    await sleep(350);
    await once(`03-pick-${v.scene}`);
    if (v.who) whoSeen.add(v.who);
    check(`obstacle ${v.tag} (${v.scene}) offers ${v.diamonds.length} diamonds with ${v.c} the only right one`, v.diamonds.length >= 4 && v.diamonds.length <= 6 && v.diamonds.filter((d) => d.ok).length === 1, v.diamonds.map((d) => d.c).join(""));
    if (!wrongPickDone) {
      const bad = v.diamonds.find((d) => !d.ok && !d.out && d.at);
      await tap(bad.at.x, bad.at.y); await sleep(200);
      const sb = await hd(`h.button("summon")`);
      await tap(sb.x, sb.y); await sleep(400);
      const a = await T();
      check("a wrong pick shows its meaning card and counts", a.card === bad.c && a.wrongPicks === 1 && a.step === "pick" && a.diamonds.find((d) => d.c === bad.c).out, JSON.stringify({ card: a.card, picks: a.wrongPicks, step: a.step }));
      await shot("04-wrong-pick");
      wrongPickDone = true; pickedChar = v.c;
    }
    const right = (await T()).diamonds.find((d) => d.ok);
    await tap(right.at.x, right.at.y); await sleep(200);
    await once("05-selected");
    await press("summon"); await sleep(250);
    continue;
  }
  if (th.step === "write" && th.writing) {
    const M = th.model;
    if (th.beat === "line") { seen.line++; await sleep(300); await once("06-line"); check(`a sung line with a gap for ${th.c}`, !!th.line && th.line.includes(th.c), th.line); if (process.env.REQUIRE_SONG) check(`no line audio before ${th.c} is written`, !(await st()).song, (await st()).song); }
    if (th.beat === "ob") await once("07-write-slip");
    if (th.beat === "seal") { seen.seal++; if (seen.seal === 1) { await sleep(300); await shot("10-demon-write"); } }
    let from = th.strokes;
    if (process.env.LOSE && M.length >= 3) {
      await drawStroke(M[0]); await drawStroke(M[1]);
      const before = await T();
      await drawStroke([...M[M.length - 1]].reverse().map(([x, y]) => [x - 10, y + 6])); await sleep(200);
      const a = await T();
      check(`a wrong stroke on ${th.c} puts out a flame`, a.lamp === before.lamp - 1, `${before.lamp}→${a.lamp}`);
      if (a.lamp === 0) { await sleep(900); await shot("20-lamp-out"); await sleep(1200); await shot("21-curtain-falls"); break; }
      from = 2;
    }
    // a wrong stroke after two good ones (the checker knows the scale then): a flame goes out
    if (!wrongStrokeDone && th.beat !== "seal" && M.length >= 3 && th.c !== pickedChar) {
      await drawStroke(M[0]); await drawStroke(M[1]);
      const before = await T();
      const wrong = [...M[M.length - 1]].reverse().map(([x, y]) => [x - 10, y + 6]);
      await drawStroke(wrong); await sleep(200);
      const a = await T();
      check("a wrong stroke is refused and puts out a flame", before.strokes === 2 && a.strokes === 2 && a.wrongStrokes === 1 && a.lamp === before.lamp - 1, JSON.stringify({ before: before.strokes, after: a.strokes, wrong: a.wrongStrokes, lamp: `${before.lamp}→${a.lamp}` }));
      await shot("08-wrong-stroke");
      wrongStrokeDone = true; lampAfterWrong = a.lamp; wrongChar = th.c; from = 2;
    } else if (wrongStrokeDone && !hintDone && th.beat !== "seal" && th.c !== wrongChar && th.c !== pickedChar && M.length >= 2) {
      await press("hint"); await sleep(500);
      const a = await T();
      check("? shows the next stroke as a hint", a.hint && a.hinted, JSON.stringify({ hint: a.hint, hinted: a.hinted }));
      await shot("09-hint");
      hintDone = true; hintedChar = th.c;
    }
    for (let i = from; i < M.length; i++) { const now = await T(); if (now.done || !now.writing) break; await drawStroke(M[now.strokes] ?? M[i]); }
    await sleep(150);
    const b = await T();
    if (!b.done && b.step === "write") check(`${th.c} finished with the model's strokes`, false, JSON.stringify({ strokes: b.strokes, of: b.of }));
    if (th.beat === "line" && process.env.REQUIRE_SONG) {
      let audio = await st();
      for (let k = 0; k < 20 && audio?.song === "loading"; k++) { await sleep(100); audio = await st(); }
      const voice = ["oldwoman", "child"].includes(th.who) ? "4AfodMgwXps9oZFhHzoj" : "WuLq5z7nEcrhppO0ZQJw";
      check(`${th.c} plays in the singer's voice`, audio?.song === th.c && audio?.songVoice === voice, `${audio?.song} ${audio?.songVoice}`);
      const remaining = (await T())?.songLeft ?? 0;
      if (!songWaitChecked && remaining > 3.6) {
        await sleep(3200);
        const playing = await T();
        check("a long line is not cut by the after timer", playing?.c === th.c && playing?.step === "after" && playing?.songLeft > 0, `${playing?.c} ${playing?.step} ${playing?.songLeft}`);
        songWaitChecked = true;
      }
    }
    if (th.beat === "ob") { await sleep(700); await once("11-summon"); }
    continue;
  }
  if (th.step === "effect") {
    if (!effects.has(th.effect)) { effects.add(th.effect); await sleep(900); await shot(`12-effect-${th.effect}-${th.c}`); }
    else if (process.env.FAST) await tap(270, SPACE.H / 2);
    await sleep(200); continue;
  }
  if (th.step === "after") {
    if (th.beat === "line" && !shots.has("06b-line-after")) { await sleep(400); await once("06b-line-after"); }
    else if (th.beat === "line" && process.env.REQUIRE_SONG && !songStopChecked && (await st()).songPlaying === "true") {
      await tap(270, SPACE.H / 2); await sleep(120);
      const afterTap = await T();
      check("a tap stops the line and goes on", (await st()).songPlaying === "false" && (afterTap?.c !== th.c || afterTap?.step !== "after"), `${(await st()).songPlaying}`);
      songStopChecked = true;
    }
    else if (process.env.FAST) await tap(270, SPACE.H / 2);
    await sleep(200); continue;
  }
  if (th.step === "rise") { await sleep(1300); await once("10a-demon-rises"); check("the river demon rises with one seal per miss", th.seals?.length === th.missed.length && th.seals.length >= 2, JSON.stringify({ seals: th.seals, missed: th.missed })); await sleep(700); continue; }
  if (th.step === "enter" && th.scene && !shots.has(`enter-${th.scene}`)) { shots.add(`enter-${th.scene}`); await sleep(500); await shot(`02b-enter-${th.scene}`); continue; }
  await sleep(100);
}
const fin = await T();
s = await st();
if (process.env.LOSE) {
  check("three wrong strokes end the act", ["over", "done", "result"].includes(s.phase) && fin.ending?.won === false && !!fin.ending.died, `${s.phase} ${JSON.stringify(fin.ending)}`);
  for (let k = 0; k < 60 && (await st()).phase !== "result"; k++) await sleep(250);
  s = await st();
  check("the result screen comes", s.phase === "result", s.phase);
  const a = await hd(`h.answer()`);
  check("the answer names the character the lamp went out on", a.died === fin.ending.died, `${a.died}`);
  await sleep(500); await shot("22-result-lost");
  check("no console errors", !errors.length, errors.join(" | "));
  writeFileSync(`${OUT}/log.txt`, log.join("\n") + `\nanswer: ${JSON.stringify(a)}\n`);
  chrome.kill();
  process.exit(log.some((l) => l.startsWith("FAIL")) ? 1 : 0);
}
check("the act reached its end", ["won", "done", "result"].includes(s.phase) && fin.ending?.won === true, `${s.phase} ${JSON.stringify(fin.ending)}`);
check("the expected beats and the demon came up", seen.line > 0 && (lineOnly || seen.ob > 0) && seen.seal >= 2, JSON.stringify(seen));
if (process.env.REQUIRE_SONG) check("a playing line was interrupted by a tap", songStopChecked);
check("the lamp kept its flames after the one wrong stroke", fin.lamp === lampAfterWrong, `${fin.lamp}`);
console.log("scenes:", [...scenes].join(" "), "· effects:", [...effects].join(" "), "· who:", [...whoSeen].join(" "));
await sleep(1600); await shot("13-curtain-call");
await sleep(1600); await shot("14-curtain-closed");
const ans = await hd(`h.answer()`);
const first = ans.log.filter((e) => e[4] !== 2), again = ans.log.filter((e) => e[4] === 2);
check("every prompt of the queue was logged once", first.length === fin.total, `${first.length} of ${fin.total}`);
check("the misses came back as second looks", again.length === fin.missed.length && (lineOnly || fin.missed.includes(pickedChar)) && fin.missed.includes(wrongChar) && fin.missed.includes(hintedChar), JSON.stringify({ again: again.map((e) => e[0]).join(""), missed: fin.missed.join(""), pickedChar, wrongChar, hintedChar }));
check("the mistakes and the hint are in the log", (lineOnly || first.some((e) => e[0] === pickedChar && e[2] >= 1)) && first.some((e) => e[0] === wrongChar && e[2] >= 1) && first.some((e) => e[0] === hintedChar && e[3] === 1), JSON.stringify(first));
for (let k = 0; k < 60 && (await st()).phase !== "result"; k++) await sleep(250);
s = await st();
check("the result screen comes", s.phase === "result", s.phase);
check("the new result shows coins", await ev(`!document.querySelector('.hd-meta-reward').hidden && /\\+\\d+ 铜钱/.test(document.querySelector('.hd-meta-reward').textContent)`, frame));
await sleep(500); await shot("15-result");
let res = null;
for (const c of contexts) { const r = await ev(`(() => { const k = document.querySelector(".hd-sealed"); return k && k.textContent ? { sealed: k.textContent, per: document.querySelector(".hd-per").textContent, clean: document.querySelector(".hd-clean").textContent } : null; })()`, c); if (r) { res = r; break; } }
check("grade.js graded it (the HTML result is filled)", !!res && Number(res.sealed) === ans.log.length, JSON.stringify(res));
const chips = (await hd(`h.buttons()`)).filter((b) => String(b.id).startsWith("res:"));
check("result chips are tappable", chips.length >= 4, `${chips.length}`);
if (chips[0]) { await tap(chips[0].x, chips[0].y); await sleep(300); await shot("16-result-pick"); }
check("no console errors", !errors.length, errors.join(" | "));
writeFileSync(`${OUT}/log.txt`, log.join("\n") + `\nscenes: ${[...scenes].join(" ")}\neffects: ${[...effects].join(" ")}\nanswer: ${JSON.stringify(ans)}\n`);
chrome.kill();
process.exit(log.some((l) => l.startsWith("FAIL")) ? 1 : 0);
