// Plays the 学堂 lesson (the learn face, pixel/src/games/hall.js) in headless Chromium: the title, every step of
// every character (writing the model's strokes), the final round, the ending and the result screen, with checks
// (the master presents each character, names its parts, demonstrates, is pleased, corrects gently) and a screenshot
// of each kind of step. Needs a collection served with the pack (see pixel/src/games/README.md).
//   node tools/play_hall.mjs <base url> <outdir> <width> [clean|mistakes|stubborn|sloppy] [face query, default learn]
// The face query picks the card: "learn tag:stage::16" for stage 16's lesson. HEIGHT=640 for a shorter phone (default 844);
// NEXT=1 presses Etude's Next at the end, so the card's next run is a review lesson. THEATRE=1, with a pack built with THEATRE=1, also checks the master's window.
// mistakes: a stroke out of order while tracing and a reversed one from memory (he shows them again), a hint from
// memory, a reversed stroke in the final round.
// stubborn: the first character gets a wrong stroke at every try (it must still move on and the lesson end).
// sloppy: every stroke wobbles (and writing from memory is smaller, off centre), like a finger would.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [BASE, OUT, WIDTH = "390", MODE = "clean", FACE = "learn"] = process.argv.slice(2);
const width = Number(WIDTH), mobile = width < 700;
mkdirSync(OUT, { recursive: true });
const probe = createServer(); await new Promise((r) => probe.listen(0, "127.0.0.1", r));
const port = probe.address().port; await new Promise((r) => probe.close(r));
const profile = mkdtempSync(join(tmpdir(), "hd-hall-"));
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
let failures = 0;
const check = (label, ok, extra = "") => { if (!ok) failures++; const l = `${ok ? "PASS" : "FAIL"} ${label}${extra ? " — " + extra : ""}`; log.push(l); console.log(l); };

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
for (let k = 0; k < 50 && (await st())?.ready !== "1"; k++) await sleep(200);
let s = await st();
check("assets loaded", s?.ready === "1");
check("the schoolhouse runs on the learn face", s?.game === "hall" && s?.mode === "learn", `game=${s?.game} mode=${s?.mode}`);
check("typing in an input does not start the lesson", await ev(`(() => { const el = document.createElement('input'); document.body.append(el); const e = new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true }); el.dispatchEvent(e); el.remove(); return !e.defaultPrevented && document.querySelector('.hd-stage').hd.phase() === 'title'; })()`, frame));
const geo = async () => {
  const f = await ev(`(() => { const r = document.querySelector('iframe[title="card"]').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
  const c = await ev(`(() => { const r = document.querySelector(".hd-canvas").getBoundingClientRect(); const c = document.querySelector(".hd-canvas"); return { x: r.x, y: r.y, w: r.width, h: r.height, fit: document.body.classList.contains("hd-fit") }; })()`, frame);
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
const drawStroke = async (pts) => { const P = pts.map(([x, y]) => at(x, y)); await down(P[0]); for (const p of P.slice(1)) { await move(p); await sleep(6); } await upEv(P.at(-1)); await sleep(50); };
const press = async (bid) => { const b = await hd(`h.button(${JSON.stringify(bid)})`); if (!b) return false; await tap(b.x, b.y); await sleep(120); return true; };
const L = () => hd(`h.lesson()`);

await shot("01-title");
await tap(270, (SPACE.H * 3) / 4); await sleep(700);
s = await st();
check("a tap starts the lesson", s.phase === "play", s.phase);
// only the demon fight shows the player's sage: none is loaded, and the menu (when there is one) has no picker
check("no sage in the lesson", s.hero === "", `hero "${s.hero}"`);
const gearB = (await hd(`h.buttons()`)).find((b) => b.id === "gear");
if (gearB) {
  await tap(gearB.x, gearB.y); await sleep(300);
  const menu = await ev(`(() => { const m = document.querySelector('.hd-meta'); return m && !m.hidden ? m.innerText : ''; })()`, frame);
  check("the menu has no sage picker", (await st()).menu === "1" && menu.includes("CHARACTER BOOK") && !menu.includes("CHOOSE SAGE"), menu);
  await shot("01b-menu");
  await ev(`document.querySelector('.hd-meta-back').click()`, frame); await sleep(300);
  check("the menu closes", (await st()).menu === "" && (await st()).phase === "play");
} else console.log("(no gear: nothing to choose outside focus mode)");

const seen = new Set(), kinds = {}, t0 = Date.now();
let since = Date.now(), wroteOutOfOrder = false, hinted = false, reversed = false, wordTapped = false, recallWrong = false, n = 0, maxBack = 0, lastKey = "";
const ordered = [], said = new Set();
let windows = 0, linesWithoutWindow = 0;
const keyOf = (l) => `${l.kind}:${l.c}:${l.tested}:${l.steps}`;
// waits until the master has said all he has to say (at most `ms`)
const quiet = async (ms = 4000) => { for (let k = 0; k < ms / 100 && (await L())?.typing; k++) await sleep(100); };
while (Date.now() - t0 < 600000) {
  s = await st();
  if (s.phase !== "play") break;
  const l = await L();
  if (!l || !l.kind) { await sleep(80); continue; }
  const key = keyOf(l), fresh = key !== lastKey;
  if (fresh) since = Date.now();
  else if (Date.now() - since > 25000) { check("no step gets stuck", false, JSON.stringify({ kind: l.kind, c: l.c, strokes: l.strokes, of: l.model.length, wrong: l.wrong, said: l.said })); break; }
  if (l.done) { if (!fresh) { await press("next"); await sleep(100); } else await sleep(150); lastKey = key; continue; }
  lastKey = key;
  // a writing step not finished yet (a stroke was refused): write on from where it stands
  if (!fresh && ["trace", "recall", "test"].includes(l.kind)) {
    if (l.strokes) { await press("clear"); await sleep(100); }
    for (let i = 0; i < l.model.length && !(await L()).done; i++) await drawStroke(l.model[(await L()).strokes] ?? l.model[i]);
    await sleep(150); continue;
  }
  if (!fresh) { await sleep(60); continue; }
  kinds[l.kind] = (kinds[l.kind] ?? 0) + 1;
  ordered.push(`${l.kind === "origin" ? "o" : l.kind === "test" ? "T" : l.kind[0]}${l.c ?? "-"}`);
  for (const t of l.said ?? []) said.add(t);
  const first = !seen.has(l.kind);
  seen.add(l.kind);
  if (l.kind === "meet" || l.kind === "origin" || l.kind === "break") {
    if (first || process.env.SHOTS) { await quiet(); await sleep(300); await shot(`${{ meet: "02-meet", origin: "03-origin", break: "08-break" }[l.kind]}-${l.c ?? "round"}`); }
    if (l.kind === "meet") {
      if (l.c === "儿" || l.c === "一") {
        const expected = `${l.c === "儿" ? "c" : "w"}:${l.c}`;
        for (let k = 0; k < 80 && (await st())?.sayKey !== expected; k++) await sleep(100);
        check(`meeting ${l.c} plays ${expected}`, (await st())?.sayKey === expected, `played ${(await st())?.sayKey}`);
      }
      check(`the master presents ${l.c}`, (l.said ?? []).some((t) => t.includes(l.c)), JSON.stringify(l.said));
      if (!wordTapped && l.words.length) {
        await tap(l.words[0].x, l.words[0].y); await sleep(400);
        const sd = (await st())?.said;
        check("tapping a word on the sheet says it", sd === l.words[0].w || sd === undefined, `said ${sd}, word ${l.words[0].w}`);
        wordTapped = true;
      }
    }
    if (l.kind === "origin") check(`the master shows ${l.c}'s parts or origin`, l.teach && (l.said ?? []).length >= 1 && l.pose === "point", `${JSON.stringify(l.said)} pose ${l.pose}`);
    if (l.kind === "meet") {
      for (let k = 0; k < 3 && keyOf(await L()) === key && !(await L()).window; k++) { await press("next"); await sleep(100); }
      const w = await L();
      if (l.role && l.role !== "line") {
        check(`window vignette starts for ${l.c}`, w.window && w.c === l.c, `role ${l.role}`);
        if (w.window) {
          windows++; if (windows === 1) { await sleep(450); await shot(`window-${l.c}-start`); await sleep(700); await shot(`window-${l.c}-middle`); await sleep(700); } else await sleep(1900); await shot(`window-${l.c}`);
          if (windows === 1) { await sleep(1000); await shot(`window-${l.c}-end`); for (let k = 0; k < 40 && (await L()).window; k++) await sleep(100); check("window finishes within five seconds", !(await L()).window); }
          else { await tap(270, 300); await sleep(150); check(`tap skips ${l.c}'s window`, !(await L()).window); }
        }
      } else if (l.role === "line") { linesWithoutWindow++; check(`line character ${l.c} has no window`, !w.window && w.c === l.c && w.kind !== "meet"); }
      else check(`no window for ${l.c} while the theatre is shelved`, !w.window);
    }
    // next: the first tap may only finish what he's saying
    for (let k = 0; k < 4 && (await L())?.kind && keyOf(await L()) === key; k++) { await press("next"); await sleep(150); }
    continue;
  }
  if (l.kind === "watch") {
    if (first) { await sleep(900); await shot(`04-watch-${l.c}`); check("the master demonstrates with his brush", /^brush-/.test((await L()).pose), (await L()).pose); }
    for (let k = 0; k < 80 && !(await L()).next; k++) await sleep(100);
    check(`watch of ${l.c} enables NEXT once played`, (await L()).next);
    await press("next"); await sleep(150);
    continue;
  }
  // a writing step: write the model's strokes (where the trace wants them; the checker takes them anywhere)
  n++;
  const M = l.model;
  if (first && l.kind !== "trace") await quiet(2500);
  if (MODE === "mistakes" && l.kind === "trace" && !wroteOutOfOrder && M.length >= 2) {
    await drawStroke(M[1]); await sleep(250);
    const a = await L();
    check("tracing a stroke out of order is refused", a.strokes === 0 && a.wrong === 1, JSON.stringify({ strokes: a.strokes, wrong: a.wrong }));
    check("the master shows the stroke again, kindly", a.ghost && a.pose === "encourage" && !a.hinted && /Watch|again|Like this/i.test(a.said.join(" ")), JSON.stringify({ ghost: a.ghost, pose: a.pose, said: a.said }));
    await sleep(700); await shot("06-gentle-correction-trace");
    wroteOutOfOrder = true;
  }
  const len = (st) => st.reduce((a, p, i) => a + (i ? Math.hypot(p[0] - st[i - 1][0], p[1] - st[i - 1][1]) : 0), 0);
  // (a character whose first stroke is a short dot takes any first stroke from memory: the checker can't place it yet)
  if (MODE === "mistakes" && l.kind === "recall" && !recallWrong && len(M[0]) > 80) {
    await drawStroke([...M[0]].reverse()); await sleep(250);
    const a = await L();
    check("a reversed stroke from memory is refused, and he shows it", a.strokes === 0 && a.wrong === 1 && a.ghost && !a.hinted, JSON.stringify({ strokes: a.strokes, wrong: a.wrong, ghost: a.ghost }));
    await sleep(700); await shot("06b-gentle-correction-recall");
    recallWrong = true;
  } else if (MODE === "mistakes" && l.kind === "recall" && recallWrong && !hinted) {
    await press("hint"); await sleep(700);
    await shot("06c-recall-hint");
    hinted = true;
  }
  if (MODE === "stubborn" && l.c === (ordered.find((o) => o[0] === "m") ?? "").slice(1)) {
    await drawStroke([...M[0]].reverse()); await sleep(150);
  }
  if (MODE === "mistakes" && l.kind === "test" && !reversed && len(M[0]) > 80) {
    await drawStroke([...M[0]].reverse()); await sleep(200);
    const a = await L();
    check("a reversed stroke in the final round is refused, without help yet", a.strokes === 0 && a.wrong >= 1 && !a.ghost, JSON.stringify({ strokes: a.strokes, wrong: a.wrong, ghost: a.ghost }));
    reversed = true;
  }
  // sloppy writing: a wobble on every point; off the trace, the character smaller and off centre
  let wob = 0;
  const sloppy = (st) => {
    if (MODE !== "sloppy") return st;
    const m = Number(process.env.SLOP) || 1, free = l.kind !== "trace", k = free ? 0.72 : 1, dx = free ? -40 : 6 * m, dy = free ? 30 : -5 * m, cx = l.sheet.x + l.sheet.w / 2, cy = l.sheet.y + l.sheet.h / 2;
    return st.map(([x, y]) => { wob += 0.9; return [cx + (x - cx) * k + dx + Math.sin(wob) * 7 * m, cy + (y - cy) * k + dy + Math.cos(wob * 1.3) * 7 * m]; });
  };
  const SHOT = { trace: "05", recall: "07", test: "09" };
  let poseAtFinish = null;
  for (let i = (await L()).strokes; i < M.length; i++) {
    await drawStroke(sloppy(M[i]));
    const state = await L();
    if (state?.done) poseAtFinish = state.pose;
    if ((first || (process.env.SHOTS && l.kind === "trace")) && i === Math.floor(M.length / 2) && !state?.done) await shot(`${SHOT[l.kind]}-${l.kind}-${l.c}`);
  }
  await sleep(120);
  const a = await L();
  if (!a.done) {
    // a stroke was refused (sloppy): write the rest cleanly from where it stands
    for (let i = a.strokes; i < M.length && !(await L()).done; i++) await drawStroke(M[(await L()).strokes] ?? M[i]);
    const b = await L();
    if (!b.done) check(`${l.kind} of ${l.c} finished with the model's strokes`, false, JSON.stringify({ strokes: b.strokes, of: M.length, wrong: b.wrong }));
    else if (MODE === "sloppy") console.log(`  (${l.kind} ${l.c}: ${a.wrong} refused, finished cleanly)`);
  }
  if (first) { const pose = poseAtFinish ?? (await L()).pose; if (MODE === "clean") check(`the master is pleased with a clean ${l.kind}`, pose === "pleased", pose); await shot(`${SHOT[l.kind]}c-${l.kind}-done`); }
  maxBack = Math.max(maxBack, a.backs);
}
const again = !!(await L())?.again;
if (again) check("review lessons have no window", windows === 0);
if (!again && process.env.THEATRE === "1" && /stage::0?1(?:\D|$)/.test(FACE)) { check("stage 1 showed story windows", windows > 0); check("stage 1 kept line characters in the lesson", linesWithoutWindow > 0); }
check(again ? "a review lesson starts with the final round" : "every kind of step came up", again ? ordered[0]?.[0] === "T" && !kinds.meet && !kinds.break : ["meet", "origin", "watch", "trace", "test", "break"].every((k) => kinds[k]) && !kinds.copy && (MODE !== "clean" || !kinds.recall), JSON.stringify(kinds));
console.log("order:", ordered.join(" "));
s = await st();
const ans = await hd(`h.answer()`);
const first = ans.log.filter((e) => e[4] === 0);
const taught = new Set(ordered.filter((o) => o[0] === "m").map((o) => o.slice(1)));
check("the final round logged each character once", (again || first.length === taught.size) && new Set(first.map((e) => e[0])).size === first.length && first.length >= 3, JSON.stringify(ans.log));
check("the answer carries the lesson", ans.mode === "learn" && ans.lesson && ans.lesson.again === again && ans.lesson.steps >= (again ? first.length : 4 * first.length + 1), JSON.stringify(ans.lesson));
if (MODE === "mistakes") {
  if (!again) check("a step went back after a mistake", ans.lesson.backs >= 2, `backs ${ans.lesson.backs}`);
  check("the reversed stroke counts in the final round", first.some((e) => e[2] >= 1), JSON.stringify(first));
  check("the missed character came back as a second look", ans.log.some((e) => e[4] === 2), JSON.stringify(ans.log));
} else if (MODE === "stubborn") {
  // three steps back while it's taught, three more when it's taught again after the final round, then on
  check("a character missed at every try goes back three times, then on (twice)", ans.lesson.backs === 6 && ans.log.some((e) => e[4] === 2), `backs ${ans.lesson.backs}, ${JSON.stringify(kinds)}`);
} else if (MODE === "sloppy") {
  const missed = Object.entries(kinds).filter(([k, n]) => ["trace", "recall"].includes(k) && n > first.length);
  check("sloppy writing still passes (few repeats)", first.every((e) => !e[3]) && ans.lesson.backs <= 2, `backs ${ans.lesson.backs}, final ${JSON.stringify(first)}, repeats ${JSON.stringify(missed)}`);
} else check("a clean lesson: every final entry clean, nothing went back", first.every((e) => !e[2] && !e[3]) && ans.lesson.backs === 0, JSON.stringify(ans));
check("the lesson ends", ["won", "done", "result"].includes(s.phase), s.phase);
await sleep(700); await shot("10-ending");
for (let k = 0; k < 60 && (await st()).phase !== "result"; k++) await sleep(250);
s = await st();
check("the result screen comes", s.phase === "result", s.phase);
await sleep(400); await shot("11-result");
check("the new result shows coins", await ev(`!document.querySelector('.hd-meta-reward').hidden && /\\+\\d+ 铜钱/.test(document.querySelector('.hd-meta-reward').textContent)`, frame));
await ev(`document.querySelector('.hd-meta-result-book').click()`, frame); await sleep(300);
check("the result book contains the lesson's characters", await ev(`document.querySelectorAll('.hd-book-char').length >= ${first.length}`, frame));
await shot("11b-result-book");
await ev(`document.querySelector('.hd-meta-back').click()`, frame); await sleep(150);
let res = null;
for (const c of contexts) { const r = await ev(`(() => { const k = document.querySelector(".hd-sealed"); return k && k.textContent ? { sealed: k.textContent, per: document.querySelector(".hd-per").textContent, clean: document.querySelector(".hd-clean").textContent } : null; })()`, c); if (r) { res = r; break; } }
check("grade.js graded it (the HTML result is filled)", !!res && res.sealed === String(first.length), JSON.stringify(res));
const chips = (await hd(`h.buttons()`)).filter((b) => String(b.id).startsWith("res:"));
check("result chips are tappable", chips.length >= first.length, chips.map((c) => c.id).join(" "));
if (chips[0]) { await tap(chips[0].x, chips[0].y); await sleep(300); await shot("12-result-pick"); }
const outer = await ev(`document.body.innerText`);
check("Next / Go again offered", /Go again|Next/.test(outer));
// NEXT=1: rate the card (Etude's Next), so playing it again is a review lesson
if (process.env.NEXT) { const ok = await ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => /^\s*Next/.test(x.innerText)); if (b) b.click(); return !!b; })()`); await sleep(1500); check("Next rates the card", ok); }
check("no console errors", !errors.length, errors.join(" | "));
writeFileSync(`${OUT}/log.txt`, log.join("\n") + `\norder: ${ordered.join(" ")}\nanswer: ${JSON.stringify(ans)}\n`);
chrome.kill();
await new Promise((resolve) => chrome.once("exit", resolve));
rmSync(profile, { recursive: true, force: true });
process.exit(failures ? 1 : 0);
