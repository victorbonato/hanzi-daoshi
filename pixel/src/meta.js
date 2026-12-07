// Anonymous play events for Etude's usage stats (etude.track): only short tokens and numbers, never what was written
// or typed. Etude drops them when the learner turned usage stats off; apps before 3.6.1 have no etude.track.
function hdTrack(action, props) {
  try { if (typeof etude.track === "function") etude.track(action, props); } catch {}
}

// Shared book, purse and cosmetic shop. Preferences never enter the graded answer.
function makeMeta({ stage, view, prefs, sound, pause, resume, setHero, heroArt }) {
  const items = [
    { id: "1-child-monk", name: "Child Monk", kind: "hero", price: 0 },
    { id: "2-ribbon-sage", name: "Ribbon Sage", kind: "hero", price: 0 },
    { id: "3-jolly-immortal", name: "Jolly Immortal", kind: "hero", price: 120 },
    { id: "4-stern-elder", name: "Stern Elder", kind: "hero", price: 200 },
    { id: "5-dragon-lord", name: "Dragon Lord", kind: "hero", price: 350 },
    { id: "black", name: "墨 · Black", kind: "ink", price: 0, color: "#14101c" },
    { id: "cinnabar", name: "朱砂 · Cinnabar", kind: "ink", price: 60, color: "#9d241e" },
    { id: "gold", name: "金 · Gold", kind: "ink", price: 120, color: "#9a6511" },
    { id: "indigo", name: "青 · Indigo", kind: "ink", price: 80, color: "#263f81" },
    { id: "jade", name: "翠 · Jade", kind: "ink", price: 100, color: "#176545" },
  ];
  let coins = Math.max(0, Math.floor(Number(prefs.coins) || 0));
  let learned = new Set(Array.from(typeof prefs.learned === "string" ? prefs.learned : ""));
  let owned = new Set(typeof prefs.owned === "string" ? prefs.owned.split(",").filter(Boolean) : []);
  let ink = items.some((i) => i.kind === "ink" && i.id === prefs.ink) ? prefs.ink : "black";
  let hero = prefs.hero || "2-ribbon-sage", current = "", previous = "menu", data = null, result = null;
  const save = (k, v) => etude.setPref?.(k, v);
  if (prefs.hero && items.some((i) => i.id === prefs.hero && i.price) && !owned.has(prefs.hero)) {
    owned.add(prefs.hero); save("owned", [...owned].join(","));
  }
  const have = (i) => !i.price || owned.has(i.id);
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  const btn = (text, fn, cls = "") => { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; };
  const coin = () => el("span", "hd-coin");
  const reading = (value, cls) => {
    const line = el("span", cls), marks = { "\u0304": "━", "\u0301": "╱", "\u030c": "∨", "\u0300": "╲" };
    for (const c of String(value).normalize("NFC")) {
      const parts = Array.from(c.normalize("NFD")), mark = parts.find((x) => marks[x]);
      if (!mark) line.append(document.createTextNode(c));
      else { const base = parts.filter((x) => x !== mark).join("").normalize("NFC"); const vowel = el("span", "hd-tone", base === "i" ? "ı" : base); vowel.dataset.mark = marks[mark]; line.append(vowel); }
    }
    return line;
  };
  const overlay = el("section", "hd-meta"); overlay.hidden = true; overlay.setAttribute("role", "dialog"); overlay.setAttribute("aria-modal", "true"); overlay.setAttribute("aria-label", "Hanzi Daoshi menu"); stage.appendChild(overlay);
  const resultRow = el("div", "hd-meta-result-row"); resultRow.hidden = true; stage.appendChild(resultRow);
  const reward = el("div", "hd-meta-reward"); reward.hidden = true; resultRow.append(reward);
  const resultButton = btn("字典", () => open("book"), "hd-meta-result-book"); resultButton.hidden = true; resultButton.setAttribute("aria-label", "Open character book"); resultRow.append(resultButton);
  const fit = () => { const scale = (stage.clientWidth || 270) / 270; overlay.style.width = "270px"; overlay.style.height = `${(stage.clientHeight || 480) / scale}px`; overlay.style.transform = `scale(${scale})`; resultRow.style.top = `${118 * scale}px`; resultRow.style.transform = `scale(${scale})`; };
  new ResizeObserver(fit).observe(stage); fit();
  const portraits = {}; let portraitLoad = null;
  const loadPortraits = () => {
    if (portraitLoad) return;
    portraitLoad = fetch(etude.asset("sprites.json")).then((r) => r.json()).then((sprites) => Promise.all(Object.entries(sprites.heroes || {}).map(async ([id, info]) => {
      const blob = await fetch(etude.asset(info.file)).then((r) => r.blob());
      const url = URL.createObjectURL(blob), image = new Image();
      await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = reject; image.src = url; });
      URL.revokeObjectURL(url); portraits[id] = { ...info, image };
    }))).then(() => { if (current === "shop" || current === "sages") render(); }).catch(() => {});
  };
  const close = () => { current = ""; overlay.hidden = true; resume(); stage.focus({ preventScroll: true }); };
  const open = (which = "menu") => { hdTrack("menu.open", { view: which }); pause(); current = which; previous = which === "book" && result ? "result" : "menu"; overlay.hidden = false; render(); };
  const back = () => { if (current === "detail") { current = "book"; render(); } else if (current === "book" || current === "shop" || current === "sages") { if (previous === "result") close(); else { current = "menu"; render(); } } else close(); };
  window.addEventListener("keydown", (e) => { if (!current) return; e.stopImmediatePropagation(); if (e.key === "Escape") { e.preventDefault(); back(); } }, true);
  let selected = null;
  const render = () => {
    overlay.replaceChildren();
    const head = el("header", "hd-meta-head"), title = el("strong", "", current === "book" || current === "detail" ? `字典 ${[...learned].filter((c) => data?.[c]).length}/${data ? Object.keys(data).length : 246}` : current === "shop" ? "商店 · SHOP" : current === "sages" ? "道士 · SAGES" : "菜单 · MENU");
    head.append(btn("‹", back, "hd-meta-back"), title); const balance = el("span", "hd-meta-balance", String(coins)); balance.prepend(coin()); head.append(balance); overlay.append(head);
    const body = el("div", "hd-meta-body"); overlay.append(body);
    overlay.append(el("footer", "hd-meta-foot", "汉字道士   ·   ESC  BACK"));
    if (current === "menu") {
      body.append(el("p", "hd-meta-intro", "Keep your discoveries and choose your style."));
      body.append(btn("字典  CHARACTER BOOK", () => { current = "book"; previous = "menu"; render(); }, "hd-meta-wide"));
      body.append(btn("商店  SHOP", () => { current = "shop"; previous = "menu"; render(); }, "hd-meta-wide"));
      if (setHero) body.append(btn("道士  CHOOSE SAGE", () => { current = "sages"; previous = "menu"; render(); }, "hd-meta-wide"));
      // A wrong reading, gloss, voice clip or stroke goes to the Etude team with this card (Etude 3.6.1 and later).
      if (typeof etude.reportProblem === "function") body.append(btn("报错  REPORT A PROBLEM", () => { hdTrack("menu.report"); close(); etude.reportProblem("content"); }, "hd-meta-wide"));
      if (etude.screen?.height && typeof etude.leaveFocus === "function") body.append(btn("LEAVE FULL SCREEN", () => { hdTrack("menu.leave"); close(); etude.leaveFocus(); }, "hd-meta-wide"));
    } else if (current === "book") {
      if (!data) { body.append(el("p", "", "Loading…")); return; }
      const grid = el("div", "hd-book-grid"); body.append(grid);
      for (const c of Object.keys(data)) {
        if (!learned.has(c)) { const slot = el("span", "hd-book-slot"); slot.setAttribute("aria-hidden", "true"); grid.append(slot); continue; }
        const b = btn(c, () => { selected = c; current = "detail"; render(); }, "hd-book-char"); b.setAttribute("aria-label", `${c}: ${data[c].short}`); grid.append(b);
      }
    } else if (current === "detail" && data?.[selected]) {
      const d = data[selected], big = btn(selected, () => { if (d.a) sound({ w: selected, a: d.a }); }, "hd-book-big"); big.setAttribute("aria-label", `Hear ${selected}`); if (!d.a) big.disabled = true; body.append(big, reading((d.p || []).join(" · "), "hd-book-pinyin"), el("h2", "", d.short), el("p", "hd-book-def", (Array.isArray(d.def) ? d.def : [d.def]).filter(Boolean).join("; ")));
      body.append(el("p", "hd-book-stage", `第${d.stage}难 · Stage ${d.stage}   ·   ${d.strokes} strokes`));
      for (const line of d.teaching || []) body.append(el("p", "hd-book-origin", line));
      if (d.like?.length) body.append(el("p", "hd-book-like", `Don't mix it up with ${d.like.join(" or ")}.`));
      body.append(el("h3", "", "词语 · WORDS"));
      for (const [w, p, meaning, a] of d.words) { const b = btn("", () => { if (a) sound({ w, a }); }, "hd-book-word"); b.append(el("span", "", w), reading(p, "hd-word-pinyin"), el("span", "", `${meaning}${a ? " ♪" : ""}`)); if (!a) b.disabled = true; body.append(b); }
    } else {
      loadPortraits();
      const shown = items.filter((i) => current === "shop" || i.kind === "hero");
      let kind = "";
      for (const i of shown) {
        if (i.kind !== kind) { kind = i.kind; body.append(el("h3", "", kind === "hero" ? "道士 · SAGES" : "笔墨 · BRUSH INKS")); }
        const row = el("div", "hd-shop-row"), label = el("div", "hd-shop-label");
        const currentArt = i.kind === "hero" && heroArt?.(i.id), art = currentArt?.image ? currentArt : portraits[i.id];
        if (art?.image && art.w && art.h) { const c = el("canvas", "hd-sage-preview"); c.width = art.w; c.height = art.h; c.getContext("2d").drawImage(art.image, 0, 0, art.w, art.h, 0, 0, art.w, art.h); label.append(c); }
        if (i.color) { const swatch = el("span", "hd-ink-swatch"); swatch.style.setProperty("--ink", i.color); label.append(swatch); }
        label.append(el("span", "", i.name)); row.append(label);
        const active = i.kind === "hero" ? hero === i.id : ink === i.id;
        const b = btn(active ? "EQUIPPED" : have(i) ? "EQUIP" : "", () => {
          if (!have(i)) {
            if (current === "sages") { current = "shop"; render(); return; }
            if (coins < i.price) { b.textContent = "NOT ENOUGH"; return; }
            coins -= i.price; owned.add(i.id); save("coins", coins); save("owned", [...owned].join(","));
            hdTrack("shop.buy", { item: i.id, kind: i.kind, price: i.price, left: coins });
          }
          if (i.kind === "hero") { hero = i.id; save("hero", hero); setHero?.(hero); }
          else { ink = i.id; save("ink", ink); }
          render();
        }, "hd-shop-action"); if (!have(i)) b.append(el("span", "hd-lock", "锁"), coin(), el("span", "", String(i.price))); if (active) b.disabled = true; row.append(b); body.append(row);
      }
    }
  };
  fetch(etude.asset("dict.json")).then((r) => { if (!r.ok) throw new Error("Dictionary unavailable"); return r.json(); }).then((d) => { data = d; if (current === "book" || current === "detail") render(); }).catch(() => { if (current === "book") { overlay.querySelector(".hd-meta-body").textContent = "Dictionary unavailable."; } });
  const resultScreen = (amount) => {
    result = true; resultRow.hidden = false; resultButton.hidden = false;
    reward.hidden = false;
    if (amount != null) {
      const purse = el("span", "hd-purse", `钱袋 ${coins - amount}`), total = coins, start = performance.now();
      const flight = el("span", "hd-coin-flight"); flight.append(coin());
      reward.replaceChildren(); reward.append(el("span", "", `+${amount} 铜钱`), flight, purse); reward.hidden = false;
      reward.classList.remove("hd-reward-fly"); void reward.offsetWidth; reward.classList.add("hd-reward-fly");
      const count = (now) => { const f = Math.min(1, Math.max(0, (now - start) / 800)); purse.textContent = `钱袋 ${total - amount + Math.round(amount * f)}`; if (f < 1) requestAnimationFrame(count); };
      requestAnimationFrame(count);
    } else { reward.replaceChildren(coin(), el("span", "hd-purse", `钱袋 ${coins}`)); }
  };
  const award = (log, score, won) => {
    const clean = log.filter((e) => e[4] !== 2 && !e[2] && !e[3]).length;
    let raw = clean + (score >= (Number(view.pass) || 0.85) ? 5 : 0) + (view.mode === "learn" && won ? 5 : 0) + (view.kind === "boss" && score >= (Number(view.pass) || 0.85) ? 20 : 0) + (view.kind === "tower" ? log.filter((e) => e[4] !== 2).length : 0);
    const now = new Date(), day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const prior = prefs.coinDay?.d === day ? Math.max(0, Number(prefs.coinDay.n) || 0) : 0;
    const full = Math.min(raw, Math.max(0, 200 - prior)), amount = full + Math.floor((raw - full) / 4);
    coins += amount; save("coins", coins); save("coinDay", { d: day, n: prior + raw });
    hdTrack("run.reward", { coins: amount, purse: coins, capped: amount < raw });
    return amount;
  };
  const saveLearned = (chars) => {
    if (!chars.size) return;
    for (const c of chars) learned.add(c);
    const value = [...learned].join("");
    if (prefs.debugLive && new TextEncoder().encode(JSON.stringify({ ...prefs, learned: value })).length > 4096) {
      const snap = { ...prefs.debugLive, events: [...(prefs.debugLive.events || [])], errors: [...(prefs.debugLive.errors || [])] };
      while (snap.events.length && new TextEncoder().encode(JSON.stringify({ ...prefs, debugLive: snap, learned: value })).length > 3800) snap.events.shift();
      while (snap.errors.length && new TextEncoder().encode(JSON.stringify({ ...prefs, debugLive: snap, learned: value })).length > 3800) snap.errors.shift();
      save("debugLive", snap);
    }
    save("learned", value);
  };
  return { open, close, resultScreen, award, saveLearned, get ink() { return items.find((i) => i.id === ink && i.kind === "ink")?.color ?? "#14101c"; }, get isOpen() { return !!current; } };
}
