// Writes data/theatre.json for the shadow theatre (the write face, pixel/src/games/theatre.js): each HSK 1 character's
// role from the roles table (artifacts/hanzi-daoshi-shadow-theatre/roles/roles.json) with data/theatre-overrides.json
// applied, and the obstacles the stage can show (a scene, who or what is in it, the question, the effect).
//   node tools/build_theatre.mjs [roles.json]
// Checks that every line character has a line holding it exactly once and every other character has an obstacle it
// solves on stage; exits 1 when one doesn't.
import { readFileSync, writeFileSync } from "node:fs";
const here = new URL("..", import.meta.url).pathname;
const json = (p) => JSON.parse(readFileSync(p, "utf8"));
const ROLES = process.argv[2] ?? here + "../artifacts/hanzi-daoshi-shadow-theatre/roles/roles.json"; // the roles table, kept outside this repo
const LAST_STAGE = json(here + "data/stages.json").filter((s) => s.level === 1).length; // HSK 1

// The obstacles the theatre stages. scene: the screen; who: the people who can have it (the first that has a puppet,
// taking turns); prop: what stands in the way; pose: who's pose while it's in the way; ask: the banner ({who}: their
// name); q: its second line; effect: what a right answer does (theatre.js plays it).
const TAGS = {
  water: { scene: "river", ask: "The river is too wide.", q: "What gets him across?", effect: "cross" },
  gap: { scene: "marsh", ask: "The marsh is too wide to cross.", q: "What gets him across?", effect: "cross" },
  dark: { scene: "cave", ask: "Too dark to go on.", q: "What gives light?", effect: "light" },
  cold: { scene: "mountain", fx: "snow", ask: "He's freezing.", q: "What warms him?", effect: "warm" },
  fire: { scene: "forest", prop: "firewall", ask: "Fire blocks the road.", q: "What puts it out?", effect: "douse" },
  heat: { scene: "forest", prop: "firewall", ask: "It's burning hot.", q: "What cools it down?", effect: "douse" },
  height: { scene: "mountain", ask: "The cliff is too high.", q: "What gets him up?", effect: "climb" },
  far: { scene: "mountain", ask: "The road is long.", q: "What speeds him on?", effect: "ride" },
  lost: { scene: "mountain", prop: "signpost", ask: "Which way?", q: "What shows the way?", effect: "way" },
  blocked: { scene: "forest", prop: "boulder", ask: "A boulder blocks the path.", q: "What clears it?", effect: "clear" },
  beast: { scene: "forest", prop: "wolf", ask: "A wolf blocks the path.", q: "What drives it off?", effect: "flee" },
  demon: { scene: "forest", prop: "spirit", ask: "A spirit bars the way.", q: "What drives it off?", effect: "flee" },
  storm: { scene: "mountain", prop: "stormcloud", fx: "rain", ask: "A storm is coming.", q: "What helps?", effect: "shelter" },
  locked: { scene: "village", ask: "The gate is locked.", q: "What opens it?", effect: "open" },
  asleep: { scene: "village", who: ["guard"], pose: "asleep", ask: "The guard is asleep.", q: "What wakes him?", effect: "wake" },
  awake: { scene: "village", who: ["guard"], pose: "standing", ask: "The guard won't let him pass.", q: "What gets him past?", effect: "pass" },
  hunger: { scene: "village", who: ["child", "oldwoman", "porter"], pose: "sad", ask: "The {who} is hungry.", q: "What helps?", effect: "help" },
  thirst: { scene: "village", who: ["porter", "oldwoman", "child"], pose: "sad", ask: "The {who} is thirsty.", q: "What helps?", effect: "help" },
  tired: { scene: "village", who: ["porter", "oldwoman", "child"], pose: "sad", ask: "The {who} is worn out.", q: "What helps?", effect: "help" },
  sad: { scene: "village", who: ["child", "oldwoman", "porter"], pose: "sad", ask: "The {who} is sad.", q: "What cheers them up?", effect: "help" },
  sick: { scene: "village", who: ["oldwoman", "child", "porter"], pose: "sad", ask: "The {who} is sick.", q: "What helps?", effect: "help" },
  heavy: { scene: "village", who: ["porter"], pose: "sad", ask: "The load is too heavy.", q: "What helps?", effect: "lift" },
  fare: { scene: "river", who: ["ferryman"], ask: "The ferryman wants his fare.", q: "What pays him?", effect: "pay" },
  message: { scene: "village", who: ["oldwoman"], pose: "sad", ask: "His family waits for news.", q: "What sends word?", effect: "send" },
};
// Who sings a line in each scene (the first with a puppet, taking turns; none: the traveller himself), and names.
const SCENES = {
  river: { singers: ["ferryman"] },
  marsh: { singers: ["ferryman"] },
  cave: { singers: [] },
  mountain: { singers: ["porter"] },
  forest: { singers: ["porter"] },
  village: { singers: ["oldwoman", "child", "guard"] },
};
const NAMES = { traveller: "traveller", ferryman: "ferryman", oldwoman: "old woman", child: "child", porter: "porter", guard: "guard" };

const roles = new Map(json(ROLES).map((r) => [r.c, r]));
const over = json(here + "data/theatre-overrides.json");
const stages = json(here + "data/stages.json").filter((s) => s.index <= LAST_STAGE);
const chars = {}, bad = [];
const count = { line: 0, thing: 0, action: 0, quality: 0 };
for (const st of stages) {
  for (const c of Array.from(st.chars)) {
    const r = roles.get(c);
    if (!r) { bad.push(`${c}: not in the roles table`); continue; }
    const asLine = over.lines[c] ?? (r.role === "line" ? r.line : null);
    let e;
    if (asLine) {
      e = { stage: st.index, role: "line", line: { zh: asLine.zh, en: asLine.en } };
      if (over.py?.[c]) e.py = over.py[c];
      if (Array.from(asLine.zh).filter((x) => x === c).length !== 1) bad.push(`${c}: its line ${asLine.zh} must hold it exactly once`);
    } else {
      const solves = (r.solves ?? []).filter((t) => TAGS[t]);
      e = { stage: st.index, role: r.role, what: r.what, solves, line: r.line ?? null };
      if (!solves.length) bad.push(`${c} (${r.role}): no obstacle it solves on stage (${(r.solves ?? []).join(", ") || "none"})`);
    }
    count[e.role]++;
    chars[c] = e;
  }
}
const out = { tags: TAGS, scenes: SCENES, names: NAMES, chars };
writeFileSync(here + "data/theatre.json", JSON.stringify(out, null, 0).replace(/\},"/g, '},\n"') + "\n");
console.log(`data/theatre.json: ${Object.keys(chars).length} characters (${Object.entries(count).map(([k, n]) => `${n} ${k}`).join(", ")}), ${Object.keys(TAGS).length} obstacles`);
if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
