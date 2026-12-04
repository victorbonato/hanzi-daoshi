// Sloppy synthetic tone gestures through src/tone.js: how often each tone is read right.
//   node tools/test_tone.cjs
const TONE = require("../src/tone.js");
let seed = 11;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const g = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return s - 3; };

// A human version of a tone contour: random size and aspect, a little tilt, wobble, and drawn as
// either a short or a long flick.
function human(tone, sloppy = 1) {
  const base = TONE.shape(tone);
  const W = 60 + rnd() * 160, Hh = W * (0.5 + rnd() * 0.6), tilt = g() * 0.06 * sloppy, ox = rnd() * 300, oy = rnd() * 300;
  const pts = [];
  for (let i = 0; i + 1 < base.length; i++) {
    const [a, b] = [base[i], base[i + 1]];
    for (let k = 0; k < 10; k++) {
      const u = k / 10;
      pts.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
  }
  pts.push(base[base.length - 1]);
  const flat = [];
  pts.forEach(([x, y], i) => {
    let X = x * W, Y = y * Hh;
    X += g() * 1.5 * sloppy; Y += g() * 1.5 * sloppy + Math.sin(i * 0.8) * 1.2 * sloppy;
    const rx = X * Math.cos(tilt) - Y * Math.sin(tilt), ry = X * Math.sin(tilt) + Y * Math.cos(tilt);
    flat.push(ox + rx, oy + ry);
  });
  if (tone === 5) return [ox, oy, ox + rnd() * 6, oy + rnd() * 6];
  return flat;
}

const conf = {};
let ok = 0, tot = 0, c23 = 0, n23 = 0;
for (const sloppy of [1, 1.7]) {
  for (let t = 1; t <= 5; t++) {
    for (let i = 0; i < 2000; i++) {
      const got = TONE.classify(human(t, sloppy)).tone;
      conf[`${t}->${got}`] = (conf[`${t}->${got}`] ?? 0) + 1;
      tot++; if (got === t) ok++;
      if (t === 2 || t === 3) { n23++; if ((t === 2 && got === 3) || (t === 3 && got === 2)) c23++; }
    }
  }
}
const pct = (a, b) => ((100 * a) / b).toFixed(1) + "%";
console.log("right:", pct(ok, tot), "| 2nd/3rd confused:", pct(c23, n23));
console.log(Object.entries(conf).filter(([k]) => k[0] !== k[3]).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} ${v}`).join(", ") || "no confusions");
if (ok / tot < 0.98 || c23 / n23 > 0.02) process.exitCode = 1;
