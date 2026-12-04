// The result screen: the run's numbers and the characters that gave trouble, filled into the type's
// <template data-on="result"> once the run is graded. Appended to the card at build time.
etude.onResult(({ grade }) => {
  const d = grade?.details;
  const $ = (s) => etude.$(s);
  const tones = etude.view?.mode === "tones";
  if (etude.view?.mode === "read") { $(".hd-k2").textContent = "per reading"; $(".hd-k3").textContent = "right first time"; }
  if (tones) { $(".hd-k2").textContent = "tones right"; $(".hd-k3").textContent = "best streak"; }
  if (!d) {
    for (const s of [".hd-sealed", ".hd-per", ".hd-clean", ".hd-time"]) $(s).textContent = "–";
    for (const s of [".hd-sec-got", ".hd-sec-hard", ".hd-sec-cast", ".hd-sec-enc"]) $(s).hidden = true;
    return;
  }
  const log = Array.isArray(d.log) ? d.log : [];
  $(".hd-sealed").textContent = d.sealed;
  $(".hd-per").textContent = tones ? (d.tones == null ? "–" : `${Math.round(d.tones)}%`) : d.perChar == null ? "–" : `${d.perChar.toFixed(1)} s`;
  $(".hd-clean").textContent = tones ? String(d.maxCombo ?? "–") : d.clean == null ? "–" : `${Math.round(d.clean)}%`;
  $(".hd-time").textContent = `${Math.round(log.reduce((s, e) => s + e[1], 0) / 1000)} s`;
  const NAMES = { trail: "Mountain trail", road: "Night road", night: "Deep night", storm: "Ink storm" };
  if (d.encounter) $(".hd-enc").textContent = NAMES[d.encounter] ?? d.encounter;
  else $(".hd-sec-enc").hidden = true;
  const chip = (k, extra = "") => `<span class="hd-chip">${etude.escape(k)}${extra}</span>`;
  if (d.died) $(".hd-got").innerHTML = chip(d.died);
  else $(".hd-sec-got").hidden = true;
  const seen = new Set();
  const hard = log.filter((e) => (e[2] > 0 || e[3]) && !seen.has(e[0]) && seen.add(e[0]));
  if (hard.length) $(".hd-hard").innerHTML = hard.slice(0, 24).map((e) => chip(e[0], `<small>${e[3] ? "hint" : `${e[2]}×`}</small>`)).join("");
  else $(".hd-sec-hard").hidden = true;
  if (log.length) $(".hd-cast").innerHTML = log.slice(0, 200).map((e) => `<span class="hd-mini${e[4] ? " is-review" : ""}" title="${(e[1] / 1000).toFixed(1)} s${e[4] === 1 ? ", review" : e[4] === 2 ? ", second look" : ""}">${etude.escape(e[0])}</span>`).join("");
  else $(".hd-sec-cast").hidden = true;
});
