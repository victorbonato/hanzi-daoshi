// Captures a representative result in the real card frame without recording a run.
// TMPDIR=... [HEIGHT=640] node tools/play_results.mjs <url> <outdir> <width> <face query> <name>
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
const [base, out, widthArg, face, name] = process.argv.slice(2);
if (!base || !out || !widthArg || !face || !name || !process.env.TMPDIR) throw new Error("Give URL, output directory, width, face query, name and TMPDIR");
mkdirSync(out, { recursive: true });
const width = Number(widthArg), mobile = width < 700, height = mobile ? Number(process.env.HEIGHT || 844) : 800;
const port = 10000 + Math.floor(Math.random() * 20000), profile = join(process.env.TMPDIR, `hd-results-${Date.now()}-${Math.random().toString(36).slice(2)}`);
const chrome = spawn("chromium", ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--hide-scrollbars", "--disable-site-isolation-trials", "--disable-features=IsolateOrigins,site-per-process", "--autoplay-policy=no-user-gesture-required", "about:blank"], { stdio: "ignore", detached: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); let ws, frame, id = 0; const pending = new Map(), contexts = new Set(), errors = [];
try {
  for (let i = 0; i < 100; i++) { try { const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json(); ws = new WebSocket(pages.find((x) => x.type === "page").webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); break; } catch { await sleep(200); } }
  if (!ws) throw new Error("Chromium did not start");
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); } if (d.method === "Runtime.executionContextCreated") contexts.add(d.params.context.id); if (d.method === "Runtime.executionContextDestroyed") contexts.delete(d.params.executionContextId); if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails?.exception?.description ?? d.params.exceptionDetails?.text); if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map((a) => a.value ?? a.description).join(" ")); };
  const send = (method, params = {}) => new Promise((resolve) => { const n = ++id; pending.set(n, resolve); ws.send(JSON.stringify({ id: n, method, params })); });
  const ev = async (expression, ctx) => { const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, ...(ctx ? { contextId: ctx } : {}) }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? "evaluation failed"); return r.result?.result?.value; };
  const check = (label, ok) => { console.log(`${ok ? "PASS" : "FAIL"} ${name}: ${label}`); if (!ok) throw new Error(label); };
  await send("Page.enable"); await send("Runtime.enable"); await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: mobile ? 3 : 1, mobile });
  if (mobile) await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
  await send("Page.navigate", { url: `${base}/study?deck=Hanzi%20Daoshi%20Pixel&q=${encodeURIComponent(`face:${face}`)}&ahead=1` });
  for (let n = 0; n < 150 && !frame; n++) { await sleep(250); for (const c of contexts) { try { if (await ev(`!!document.querySelector('.hd-stage')`, c)) { frame = c; break; } } catch {} } }
  if (!frame) console.log("Study page:", await ev(`document.body.innerText.slice(0,1000)`));
  check("card frame loaded", !!frame);
  for (let n = 0; n < 100 && !(await ev(`document.querySelector('.hd-stage').dataset.ready === '1'`, frame)); n++) await sleep(200);
  check("assets loaded", await ev(`document.querySelector('.hd-stage').dataset.ready === '1'`, frame));
  if (!mobile) { await ev(`document.querySelector('iframe[title="card"]').scrollIntoView({block:'center'})`); await sleep(300); }
  const log = [["上", 3200, 1, 0, 0], ["人", 2400, 0, 0, 0], ["大", 2600, 0, 1, 0], ["上", 2100, 0, 0, 2]];
  const result = { preview: true, answer: { mode: face.split(" ")[0], log, ms: 16000, died: name === "boss" ? "儿" : null, letters: 2 }, grade: { score: 0.72, details: { log, sealed: 4, perChar: 2.6, clean: 50, tones: 50, maxCombo: 2, died: name === "boss" ? "儿" : null } } };
  await ev(`document.querySelector('iframe[title="card"]').contentWindow.postMessage(${JSON.stringify({ etude: 1, type: "result", result, morph: false })}, '*')`);
  for (let i = 0; i < 40 && (await ev(`document.querySelector('.hd-stage').dataset.phase`, frame)) !== "result"; i++) await sleep(100);
  check("result screen rendered", (await ev(`document.querySelector('.hd-stage').dataset.phase`, frame)) === "result");
  await ev(`(() => {const r=document.querySelector('.hd-meta-reward'); r.replaceChildren(); const c=document.createElement('span'); c.className='hd-coin'; const f=document.createElement('span'); f.className='hd-coin-flight'; f.append(c); const n=document.createElement('span'); n.textContent='+12 铜钱'; const p=document.createElement('span'); p.className='hd-purse'; p.textContent='钱袋 999'; r.append(n,f,p);})()`, frame);
  await sleep(1500);
  await ev(`new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`, frame);
  const geom = await ev(`(() => { const c=document.querySelector('.hd-canvas').getBoundingClientRect(), row=document.querySelector('.hd-meta-result-row').getBoundingClientRect(), b=document.querySelector('.hd-meta-result-book').getBoundingClientRect(), r=document.querySelector('.hd-meta-reward').getBoundingClientRect(), scale=c.width/270; return { c:{top:c.top,width:c.width}, row:{top:row.top,bottom:row.bottom,left:row.left,right:row.right}, b:{left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height}, r:{left:r.left,right:r.right,top:r.top,bottom:r.bottom}, scale }; })()`, frame);
  check("reserved row clears score and tiles", geom.row.top >= geom.c.top + 116 * geom.scale - 1 && geom.row.bottom <= geom.c.top + 156 * geom.scale + 1);
  check("book and reward do not overlap", geom.r.right <= geom.b.left + 1 && geom.b.width >= 44 && geom.b.height >= 44);
  check("flying coin is clipped to its reward row", await ev(`getComputedStyle(document.querySelector('.hd-meta-reward')).overflow === 'hidden'`, frame));
  check("coin flies in its own space between reward and purse", await ev(`(() => { const r=document.querySelector('.hd-meta-reward'), f=r.querySelector('.hd-coin-flight'), n=r.firstElementChild, p=r.querySelector('.hd-purse'); const a=n.getBoundingClientRect(), b=f.getBoundingClientRect(), c=p.getBoundingClientRect(); return getComputedStyle(f).overflow === 'hidden' && a.right <= b.left + 1 && b.right <= c.left + 1; })()`, frame));
  if (name === "boss") {
    const pos = await ev(`(() => { const f=document.querySelector('iframe[title="card"]').getBoundingClientRect(); return {x:f.x,y:f.y}; })()`);
    const point = await ev(`(() => { const c=document.querySelector('.hd-canvas').getBoundingClientRect(), h=document.querySelector('.hd-stage').hd; return {x:c.x+c.width*32/(h.W/2),y:c.y+c.height*245/(h.H/2)}; })()`, frame);
    const x = pos.x + point.x, y = pos.y + point.y;
    if (mobile) { await send("Input.dispatchTouchEvent", {type:"touchStart",touchPoints:[{x,y}]}); await send("Input.dispatchTouchEvent", {type:"touchEnd",touchPoints:[]}); }
    else { await send("Input.dispatchMouseEvent", {type:"mousePressed",x,y,button:"left",buttons:1,clickCount:1}); await send("Input.dispatchMouseEvent", {type:"mouseReleased",x,y,button:"left",buttons:0,clickCount:1}); }
    for (let i=0; i<50 && (await ev(`document.querySelector('.hd-stage').dataset.sayKey`, frame)) !== 'c:儿'; i++) await sleep(100);
    check("the character result plays its solo clip", (await ev(`document.querySelector('.hd-stage').dataset.sayKey`, frame)) === 'c:儿');
  }
  check("no console errors", errors.length === 0);
  const shot = await send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(out, `${name}.png`), Buffer.from(shot.result.data, "base64"));
} finally { try { ws?.close(); } catch {} try { process.kill(-chrome.pid, "SIGKILL"); } catch {} if (chrome.exitCode == null && chrome.signalCode == null) await Promise.race([new Promise((r) => chrome.once("exit", r)), sleep(2000)]); await sleep(250); rmSync(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }); }
