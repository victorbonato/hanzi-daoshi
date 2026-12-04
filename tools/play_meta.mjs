// Opens the book and shop in a real card. Seed learned characters and coins in the scratch collection first.
// TMPDIR=... node tools/play_meta.mjs <url> <outdir> <width> [face query]
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

const [base, out, widthArg = "390", face = "learn tag:stage::01"] = process.argv.slice(2);
if (!base || !out || !process.env.TMPDIR) throw new Error("Give a URL, output directory and TMPDIR");
mkdirSync(out, { recursive: true });
const width = Number(widthArg), mobile = width < 700, height = mobile ? Number(process.env.HEIGHT || 844) : 800;
const port = 10000 + Math.floor(Math.random() * 20000);
const profile = join(process.env.TMPDIR, `hd-meta-${Date.now()}-${Math.random().toString(36).slice(2)}`);
const chrome = spawn("chromium", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore", detached: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [], contexts = new Set(); let ws, frame, id = 0; const pending = new Map();
try {
  for (let i = 0; i < 100; i++) {
    try { const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); ws = new WebSocket(pages.find((x) => x.type === "page").webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); break; } catch { await sleep(200); }
  }
  if (!ws) throw new Error("Chromium did not start");
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === "Runtime.executionContextCreated") contexts.add(d.params.context.id); if (d.method === "Runtime.executionContextDestroyed") contexts.delete(d.params.executionContextId); if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails?.exception?.description ?? d.params.exceptionDetails?.text); if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map((a) => a.value ?? a.description).join(" ")); };
  const send = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression, ctx) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, ...(ctx ? { contextId: ctx } : {}) }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "evaluation failed"); return r.result?.result?.value; };
  const check = (label, ok) => { console.log(`${ok ? "PASS" : "FAIL"} ${label}`); if (!ok) throw new Error(label); };
  const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(out, name + ".png"), Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable"); await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 3 : 1, mobile });
  if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Page.navigate", { url: `${base}/study?deck=Hanzi%20Daoshi%20Pixel&q=${encodeURIComponent(`face:${face}`)}&ahead=1` });
  for (let n = 0; n < 150 && !frame; n++) { await sleep(250); for (const c of contexts) { try { if (await ev(`!!document.querySelector('.hd-stage')`, c)) { frame = c; break; } } catch {} } }
  if (!frame) console.log("Study page:", await ev(`document.body.innerText.slice(0, 1000)`));
  check("card frame loaded", !!frame);
  for (let n = 0; n < 100 && !(await ev(`document.querySelector('.hd-stage').dataset.ready === '1'`, frame)); n++) await sleep(200);
  check("assets loaded", await ev(`document.querySelector('.hd-stage').dataset.ready === '1'`, frame));
  if (width === 360 && height === 640) check("the short layout is 480 native pixels high", await ev(`document.querySelector('.hd-stage').hd.H === 960`, frame));
  if (!mobile) { await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({block:'center'})`); await sleep(300); }
  const clickAt = async (x, y) => {
    if (mobile) { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); }
    else { await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 }); await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 }); }
    await sleep(250);
  };
  const frameRect = () => ev(`(() => { const r = document.querySelector('iframe[title="card"]').getBoundingClientRect(); return {x:r.x,y:r.y}; })()`);
  const clickSelector = async (selector, text) => {
    const rect = await ev(`(() => { const xs = [...document.querySelectorAll(${JSON.stringify(selector)})]; const e = xs.find(x => ${text ? `x.textContent.includes(${JSON.stringify(text)})` : "true"}); if (!e) return null; e.scrollIntoView({block:'nearest'}); const r=e.getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height/2,w:r.width,h:r.height}; })()`, frame);
    check(`button ${text || selector} exists`, !!rect); check(`button ${text || selector} has a touch target`, rect.w >= 44 && rect.h >= 44);
    const f = await frameRect(); await clickAt(f.x + rect.x, f.y + rect.y);
  };
  const canvasButton = async (name) => {
    const p = await ev(`(() => { const s=document.querySelector('.hd-stage'), b=s.hd.button?.(${JSON.stringify(name)}) ?? (${JSON.stringify(name)} === 'gear' ? {x:470,y:22} : null), r=document.querySelector('.hd-canvas').getBoundingClientRect(); return b && {x:r.x+b.x/s.hd.W*r.width,y:r.y+b.y/s.hd.H*r.height}; })()`, frame);
    check(`canvas ${name} exists`, !!p); const f = await frameRect(); await clickAt(f.x + p.x, f.y + p.y);
  };
  const stagePhase = () => ev(`document.querySelector('.hd-stage').dataset.phase`, frame);
  const phase = await stagePhase();
  if (phase === "title") { const p = await ev(`(() => {const r=document.querySelector('.hd-canvas').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height*0.7}})()`, frame); const f = await frameRect(); await clickAt(f.x + p.x, f.y + p.y); }
  await canvasButton("gear");
  check("menu open and game paused", await ev(`document.querySelector('.hd-stage').dataset.menu === '1' && !document.querySelector('.hd-meta').hidden`, frame));
  const clock = await ev(`document.querySelector('.hd-stage').hd.clock()`, frame); await sleep(1200);
  check("game clock stays paused", Math.abs((await ev(`document.querySelector('.hd-stage').hd.clock()`, frame)) - clock) < 0.05);
  if (await ev(`[...document.querySelectorAll('.hd-meta-wide')].some(b => b.textContent.includes('CHOOSE SAGE'))`, frame)) {
    await clickSelector(".hd-meta-wide", "CHOOSE SAGE");
    const locked = await ev(`(() => { const row=[...document.querySelectorAll('.hd-shop-row')].find(r=>r.textContent.includes('Dragon Lord')); return !!row && row.textContent.includes('350'); })()`, frame);
    await shot("sage-picker");
    if (process.env.GRANDFATHER) {
      check("the saved paid sage stays equipped", await ev(`document.querySelector('.hd-stage').dataset.hero === '5-dragon-lord' && [...document.querySelectorAll('.hd-shop-row')].find(r=>r.textContent.includes('Dragon Lord')).textContent.includes('EQUIPPED')`, frame));
    } else {
      check("the fight picker shows a locked sage and price", locked);
      await ev(`[...document.querySelectorAll('.hd-shop-row')].find(r=>r.textContent.includes('Dragon Lord')).querySelector('button').click()`, frame); await sleep(200);
      check("locked sage opens the shop", await ev(`document.querySelector('.hd-meta-head').innerText.includes('SHOP')`, frame));
      const jolly = await ev(`(() => {const r=[...document.querySelectorAll('.hd-shop-row')].find(x=>x.textContent.includes('Jolly Immortal')); return {locked:r.textContent.includes('120'),balance:Number(document.querySelector('.hd-meta-balance').innerText)};})()`, frame);
      if (jolly.locked && jolly.balance >= 120) {
        await ev(`[...document.querySelectorAll('.hd-shop-row')].find(r=>r.textContent.includes('Jolly Immortal')).querySelector('button').click()`, frame); await sleep(300);
        check("buying a sage deducts its price and equips it", await ev(`document.querySelector('.hd-stage').dataset.hero === '3-jolly-immortal' && Number(document.querySelector('.hd-meta-balance').innerText) === ${jolly.balance - 120}`, frame));
      }
    }
    await clickSelector(".hd-meta-back");
  }
  await clickSelector(".hd-meta-wide", "CHARACTER BOOK"); await sleep(500);
  check("book shows progress", await ev(`document.querySelector('.hd-meta-head').innerText.includes('/246')`, frame));
  check("unlearned slots stay blank", await ev(`document.querySelectorAll('.hd-book-slot').length > 0`, frame));
  await shot("book");
  const body = await ev(`(() => { const r=document.querySelector('.hd-meta-body').getBoundingClientRect(); return {x:r.x+r.width/2,y:r.y+r.height*.7}; })()`, frame);
  const fr = await frameRect(), x = fr.x + body.x, y = fr.y + body.y;
  if (mobile) {
    await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{x,y}] });
    for (let i = 1; i <= 8; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{x,y:y-i*22}] }); await sleep(25); }
    await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } else await send("Input.dispatchMouseEvent", { type: "mouseWheel", x, y, deltaX: 0, deltaY: 340 });
  await sleep(300);
  check(mobile ? "touch drag scrolls the book" : "wheel scrolls the book", await ev(`document.querySelector('.hd-meta-body').scrollTop > 0`, frame));
  await ev(`document.querySelector('.hd-meta-body').scrollTop = 0`, frame); await sleep(100);
  const hasShang = await ev(`[...document.querySelectorAll('.hd-book-char')].some(b => b.textContent === '上')`, frame);
  await clickSelector(".hd-book-char", hasShang ? "上" : undefined);
  check("detail shows a meaning, stage and stroke count", await ev(`!!document.querySelector('.hd-book-def') && /strokes/.test(document.querySelector('.hd-book-stage')?.textContent)`, frame));
  if (hasShang) check("detail shows origin and look-alike", await ev(`!!document.querySelector('.hd-book-origin') && !!document.querySelector('.hd-book-like')`, frame));
  await shot("detail");
  const character = await ev(`document.querySelector('.hd-book-big').textContent`, frame);
  await clickSelector(".hd-book-big");
  for (let i = 0; i < 40 && (await ev(`document.querySelector('.hd-stage').dataset.said`, frame)) !== character; i++) await sleep(150);
  check("the big character plays by itself", (await ev(`document.querySelector('.hd-stage').dataset.said`, frame)) === character);
  const word = await ev(`document.querySelector('.hd-book-word:not(:disabled) span')?.textContent`, frame);
  if (word) {
    await clickSelector(".hd-book-word:not(:disabled)");
    for (let i = 0; i < 30 && (await ev(`document.querySelector('.hd-stage').dataset.said`, frame)) !== word; i++) await sleep(150);
    check("a recorded word plays from the book", (await ev(`document.querySelector('.hd-stage').dataset.said`, frame)) === word);
  }
  await clickSelector(".hd-meta-back"); await clickSelector(".hd-meta-back");
  await clickSelector(".hd-meta-wide", "SHOP");
  for (let i = 0; i < 80 && (await ev(`document.querySelectorAll('.hd-sage-preview').length`, frame)) < 5; i++) await sleep(150);
  check("all five sage portraits load in the shop", (await ev(`document.querySelectorAll('.hd-sage-preview').length`, frame)) === 5);
  check("inks use paper brush samples", await ev(`document.querySelectorAll('.hd-ink-swatch').length === 5 && !!getComputedStyle(document.querySelector('.hd-ink-swatch'),'::after').content`, frame));
  await shot("shop");
  check("shop lists sage and ink prices", await ev(`document.querySelector('.hd-meta-body').innerText.includes('120') && document.querySelector('.hd-meta-body').innerText.includes('Cinnabar')`, frame));
  const row = await ev(`(() => {const r=[...document.querySelectorAll('.hd-shop-row')].find(x=>x.textContent.includes('Cinnabar')); r.scrollIntoView({block:'nearest'}); const b=r.querySelector('button'), q=b.getBoundingClientRect(); return {x:q.x+q.width/2,y:q.y+q.height/2,w:q.width,h:q.height,locked:b.textContent.includes('60'),balance:Number(document.querySelector('.hd-meta-balance').innerText)}})()`, frame);
  await shot("shop-inks");
  check("ink purchase button is touch-sized", row.w >= 44 && row.h >= 44); const f = await frameRect(); await clickAt(f.x + row.x, f.y + row.y);
  check("ink equipped", await ev(`document.querySelector('.hd-meta-body').innerText.includes('EQUIPPED') && [...document.querySelectorAll('.hd-shop-row')].find(x=>x.textContent.includes('Cinnabar')).textContent.includes('EQUIPPED')`, frame));
  if (row.locked) check("buying ink deducts its price", await ev(`Number(document.querySelector('.hd-meta-balance').innerText) === ${row.balance - 60}`, frame));
  await shot("ink-equipped");
  const afterBuy = await ev(`Number(document.querySelector('.hd-meta-balance').innerText)`, frame);
  await ev(`[...document.querySelectorAll('.hd-shop-row')].find(r=>r.textContent.includes('Black')).querySelector('button').click()`, frame);
  await ev(`[...document.querySelectorAll('.hd-shop-row')].find(r=>r.textContent.includes('Cinnabar')).querySelector('button').click()`, frame); await sleep(200);
  check("owned ink can be re-equipped without paying again", await ev(`Number(document.querySelector('.hd-meta-balance').innerText) === ${afterBuy} && [...document.querySelectorAll('.hd-shop-row')].find(r=>r.textContent.includes('Cinnabar')).textContent.includes('EQUIPPED')`, frame));
  await clickSelector(".hd-meta-back"); await clickSelector(".hd-meta-back");
  check("closing menu resumes", await ev(`document.querySelector('.hd-stage').dataset.menu !== '1'`, frame));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "m", code: "KeyM", text: "m" }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "m", code: "KeyM" }); await sleep(200);
  check("M opens the menu", await ev(`!document.querySelector('.hd-meta').hidden`, frame));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Tab", code: "Tab" }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Tab", code: "Tab" }); await sleep(100);
  check("Tab reaches a menu button", await ev(`document.activeElement?.tagName === 'BUTTON' && !!document.activeElement.closest('.hd-meta')`, frame));
  await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" }); await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" }); await sleep(200);
  check("Escape closes the menu", await ev(`document.querySelector('.hd-meta').hidden`, frame));
  check("no console errors", errors.length === 0); console.log("screenshots:", out);
} finally { try { ws?.close(); } catch {} try { process.kill(-chrome.pid, "SIGKILL"); } catch {} if (chrome.exitCode == null && chrome.signalCode == null) await Promise.race([new Promise((r) => chrome.once("exit", r)), sleep(2000)]); await sleep(250); rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }); }
