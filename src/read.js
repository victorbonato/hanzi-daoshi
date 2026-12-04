// The read mode's choices: the marked character's reading in its word, and two wrong ones that are easy to
// fall for: the same syllable in another tone, and the reading of a character that shares a component with
// it. Each wrong choice names a character that is read that way, when there is one, for the feedback.
const READ = (() => {
  const MARK = { 1: "̄", 2: "́", 3: "̌", 4: "̀" };
  const plain = (s) => s.normalize("NFD").replace(/[̀́̄̌]/g, "").normalize("NFC").toLowerCase();
  const toneOf = (s) => { const d = s.normalize("NFD"); for (const [t, m] of Object.entries(MARK)) if (d.includes(m)) return Number(t); return 5; };
  // The mark goes on a or e, on the o of ou, and otherwise on the last vowel.
  const withTone = (p, t) => {
    if (t === 5 || !MARK[t]) return p;
    const d = p.normalize("NFD");
    let i = d.search(/[ae]/);
    if (i < 0) i = d.indexOf("ou");
    if (i < 0) for (let k = d.length - 1; k >= 0; k--) if ("iouü".includes(d[k]) || (d[k] === "u" && d[k + 1] === "̈")) { i = k; break; }
    if (i < 0) return p;
    const at = d[i + 1] === "̈" ? i + 2 : i + 1;
    return (d.slice(0, at) + MARK[t] + d.slice(at)).normalize("NFC");
  };
  // Every reading in the data, with a character that has it.
  let index = null;
  const readers = (DATA) => {
    if (index) return index;
    index = new Map();
    for (const h of Object.values(DATA)) for (const p of h.p || []) { const k = p.toLowerCase(); if (!index.has(k)) index.set(k, h.c); }
    return index;
  };
  const pick = (list, rand) => list[Math.floor(rand() * list.length)];
  const options = (word, target, DATA, rand = Math.random) => {
    const c = Array.from(word.w)[target];
    let right = String((word.syl || [])[target] || (DATA[c]?.p || [""])[0]).toLowerCase();
    // An erhua "r" has no vowel to carry a tone: ask for the character's own reading instead.
    if (!/[aeiouüv]/.test(plain(right)) && DATA[c]?.p?.length) right = DATA[c].p[0].toLowerCase();
    const own = new Set((DATA[c]?.p || []).map((p) => p.toLowerCase()));
    own.add(right);
    const real = readers(DATA);
    const base = plain(right), tone = toneOf(right);
    const tones = [1, 2, 3, 4].filter((t) => t !== tone).map((t) => withTone(base, t)).filter((p) => !own.has(p));
    const parts = new Set(DATA[c]?.parts || []);
    const looks = [];
    if (parts.size) {
      for (const h of Object.values(DATA)) {
        if (h.c === c || !(h.parts || []).some((x) => parts.has(x))) continue;
        for (const p of h.p || []) { const k = p.toLowerCase(); if (!own.has(k)) looks.push({ p: k, of: h.c }); }
      }
    }
    const wrong = [];
    const add = (p, of) => { if (p && !own.has(p) && !wrong.some((w) => w.p === p)) wrong.push({ p, of: of ?? real.get(p) ?? null }); };
    // A tone trap, preferring one that is a real reading; then a look-alike's reading; then whatever is left.
    const realTones = tones.filter((p) => real.has(p));
    add(pick(realTones.length ? realTones : tones, rand));
    if (looks.length) { const l = pick(looks, rand); add(l.p, l.of); }
    for (const p of tones) if (wrong.length < 2) add(p);
    const all = [{ p: right, ok: true, of: c }, ...wrong.slice(0, 2).map((w) => ({ ...w, ok: false }))];
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    return all;
  };
  return { options, plain, toneOf, withTone };
})();
if (typeof module !== "undefined") module.exports = READ;
