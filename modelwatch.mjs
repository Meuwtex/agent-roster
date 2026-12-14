// Model watch: notice when an agent CLI starts or stops offering a model, so the
// roster gets updated without anyone having to remember to read model news.
//
// Pure logic, no I/O: probe.mjs gathers the model ids each CLI reports and the
// roster text, and stores the returned state. Tested in test/modelwatch.mjs.

export const NEW_DAYS = 7; // flag a new model family for this long, or until the roster mentions it
export const STALE_DAYS = 14; // a roster family unlisted this long, while its CLI answers, is flagged
const FORGET_DAYS = 90; // drop unlisted, unmentioned ids from the state after this long
const DAY = 864e5;

/** Strip effort/speed suffixes so `x-high`, `x-low-fast` and `x` count as one family. */
export function family(id) {
  let f = id.toLowerCase().replace(/\[[^\]]*\]$/, "");
  for (let prev = ""; prev !== f; ) { prev = f; f = f.replace(/-(minimal|none|low|medium|high|xhigh|max|fast|thinking)$/, ""); }
  return f;
}

/**
 * Returns mentions(id): true if the roster names the id, any id of its family, or the family in
 * prose, with spaces, dots and dashes treated alike ("Claude Opus 5.5" names claude-opus-5-5).
 */
export function rosterMentions(rosterText) {
  const t = (rosterText || "").toLowerCase();
  const tokens = new Set(t.match(/[a-z0-9][\w.:-]*[\w]/g) || []);
  const fams = new Set([...tokens].map(family));
  const loose = (x) => ` ${x.replace(/[^a-z0-9]+/g, " ").trim()} `;
  const looseText = loose(t);
  return (id) => {
    const f = family(id);
    return tokens.has(id.toLowerCase()) || fams.has(f) || looseText.includes(loose(f));
  };
}

/**
 * @param state      previous state (null on first run)
 * @param current    { [source]: string[] } model ids from each CLI that answered this run
 * @param rosterText the user's roster.md ("" if none)
 * @param now        ms timestamp
 * @returns { state, report: { baseline?: number, unmentioned: [{source, families}], fresh: [{source, family, ids, first}], stale: [{source, family, last}] } }
 *   unmentioned: for a source seen for the first time, the families it lists that the roster doesn't name (one-time).
 */
export function watchModels(state, current, rosterText, now) {
  const s = state && state.models ? structuredClone(state) : { sources: {}, models: {} };
  const report = { unmentioned: [], fresh: [], stale: [] };
  const mentions = rosterMentions(rosterText);

  for (const [source, ids] of Object.entries(current)) {
    if (!ids || !ids.length) continue;
    // A source seen for the first time (first run, a CLI just installed or logged in)
    // only sets a baseline: its whole list isn't news.
    const newSource = !s.sources[source];
    s.sources[source] = { lastOk: now };
    if (newSource) {
      const fams = [...new Set(ids.filter((id) => !mentions(id)).map(family))].sort();
      if (fams.length) report.unmentioned.push({ source, families: fams });
    }
    for (const id of new Set(ids)) {
      const k = `${source}\t${id}`;
      const m = s.models[k] || { first: newSource ? 0 : now };
      m.last = now;
      s.models[k] = m;
    }
  }
  if (!state || !state.models) {
    report.baseline = Object.keys(s.models).length;
    return { state: s, report };
  }

  // Group by (source, family): a family is new if all its ids are new; stale if none is listed any more.
  const groups = new Map();
  for (const [k, m] of Object.entries(s.models)) {
    const [source, id] = k.split("\t");
    const gk = `${source}\t${family(id)}`;
    const g = groups.get(gk) || { source, family: family(id), ids: [], listed: [], first: Infinity, last: 0 };
    g.ids.push(id);
    if (m.last === now) g.listed.push(id);
    g.first = Math.min(g.first, m.first);
    g.last = Math.max(g.last, m.last);
    groups.set(gk, g);
  }
  for (const g of groups.values()) {
    const answeredNow = s.sources[g.source]?.lastOk === now;
    if (g.first > 0 && now - g.first < NEW_DAYS * DAY && g.listed.length && !mentions(g.ids[0]))
      report.fresh.push({ source: g.source, family: g.family, ids: g.listed.sort(), first: g.first });
    if (answeredNow && now - g.last >= STALE_DAYS * DAY && mentions(g.ids[0]))
      report.stale.push({ source: g.source, family: g.family, last: g.last });
  }
  for (const [k, m] of Object.entries(s.models)) {
    const [source, id] = k.split("\t");
    if (s.sources[source]?.lastOk === now && now - m.last >= FORGET_DAYS * DAY && !mentions(id)) delete s.models[k];
  }
  return { state: s, report };
}
