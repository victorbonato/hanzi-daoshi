// Check both games' live debug snapshots against Etude's UTF-8 preference limit.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");

for (const file of ["pixel/src/core.js", "pixel/src/card.src.js"]) {
  const source = readFileSync(file, "utf8");
  const start = source.indexOf("  const liveSnap = ");
  const end = source.indexOf("\n  if (REC) {", start);
  assert(start >= 0 && end > start, `${file}: snapshot function found`);
  const make = new Function("etude", "REC", "view", "GAME", "MODE", "KIND", "WORLD_ID", "hero", "performance", "TextEncoder", `let liveAt = 0, liveErrors = 0; ${source.slice(start, end)}; return liveSnap;`);
  const prefs = { debug: true, other: "字".repeat(250) };
  let snapshot;
  const etude = { prefs, setPref: (_key, value) => { snapshot = value; } };
  const REC = { errors: Array.from({ length: 4 }, () => ({ msg: "错".repeat(350), stack: "堆".repeat(300) })), events: Array.from({ length: 30 }, (_, i) => [i, "文字", { v: "字".repeat(100) }]) };
  make(etude, REC, { title: "学堂" }, "hall", "write", "stage", "courtyard", "sage", { now: () => 5000 }, TextEncoder)(true);
  assert(snapshot && snapshot.errors.length, `${file}: recent error retained`);
  const bytes = Buffer.byteLength(JSON.stringify({ ...prefs, debugLive: snapshot }));
  assert(bytes <= 4096, `${file}: ${bytes} bytes`);
  console.log(`${file}: ${bytes} bytes`);
}
