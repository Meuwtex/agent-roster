// Model watch: notice when an agent CLI starts or stops offering a model, so the
// roster gets updated without anyone having to remember to read model news.
//
// Pure logic, no I/O: probe.mjs gathers the model ids each CLI reports and the
// roster text, and stores the returned state. Tested in test/modelwatch.mjs.

export const NEW_DAYS = 7; // flag a new model family for this long, or until the roster mentions it
export const STALE_DAYS = 14; // a roster family unlisted this long, while its CLI still answers, is flagged
const FORGET_DAYS = 90; // drop a family nobody mentions after it has been unlisted this long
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
 * A prose match must not continue into a further version number, so "grok-4.7" doesn't name
 * "grok-4".
 */
export function rosterMentions(rosterText) {
  const t = (rosterText || "").toLowerCase();
  const tokens = new Set(t.match(/[a-z0-9][\w.:-]*[\w]/g) || []);
  const fams = new Set([...tokens].map(family));
  const words = t.split(/[^a-z0-9]+/).filter(Boolean);
  return (id) => {
    const f = family(id);
    if (tokens.has(id.toLowerCase()) || fams.has(f)) return true;
    const fw = f.split(/[^a-z0-9]+/).filter(Boolean);
    for (let i = 0; i + fw.length <= words.length; i++) {
      if (fw.every((w, j) => words[i + j] === w) && !/^\d+$/.test(words[i + fw.length] ?? "")) return true;
    }
    return false;
  };
}

/**
 * @param state      previous state (null on first run)
 * @param current    { [source]: { ids: string[], at: ms when the CLI actually produced this list,
 *                     complete: false if the list is known to be partial (then it can only add) } }
 *                   Include a source only when its CLI answered; an empty `ids` means it answered
 *                   with no models. A list no newer than the last one recorded is ignored (a cache
 *                   replay must not move timestamps or retire anything).
 * @param rosterText the user's roster.md ("" if none)
 * @param now        ms timestamp
 * @returns { state, report: { baseline?: number, unmentioned: [{source, families}],
 *            fresh: [{source, family, ids, first}], stale: [{source, family, last}] } }
 *   unmentioned: for a source seen for the first time, the families it lists that the roster
 *   doesn't name (reported once).
 */
export function watchModels(state, current, rosterText, now) {
  const s = state && state.models ? structuredClone(state) : { sources: {}, models: {} };
  const report = { unmentioned: [], fresh: [], stale: [] };
  const mentions = rosterMentions(rosterText);

  for (const [source, { ids = [], at = now, complete = true }] of Object.entries(current)) {
    const prev = s.sources[source];
    if (prev && at <= prev.lastOk) continue;
    // A source seen for the first time (first run, a CLI just installed or logged in)
    // only sets a baseline: its whole list isn't news.
    const newSource = !prev;
    s.sources[source] = { lastOk: at, complete };
    if (newSource) {
      const fams = [...new Set(ids.filter((id) => !mentions(id)).map(family))].sort();
      if (fams.length) report.unmentioned.push({ source, families: fams });
    }
    for (const id of new Set(ids)) {
      const k = `${source}\t${id}`;
      const m = s.models[k] || { first: newSource ? 0 : at };
      m.last = at;
      s.models[k] = m;
    }
  }
  if (!state || !state.models) {
    report.baseline = Object.keys(s.models).length;
    return { state: s, report };
  }

  // Judge by (source, family): a family is new if all its ids are new, gone if none is listed.
  const groups = new Map();
  for (const [k, m] of Object.entries(s.models)) {
    const [source, id] = k.split("\t");
    const gk = `${source}\t${family(id)}`;
    const g = groups.get(gk) || { source, family: family(id), keys: [], ids: [], listed: [], first: Infinity, last: 0 };
    g.keys.push(k);
    g.ids.push(id);
    if (m.last === s.sources[source]?.lastOk) g.listed.push(id);
    g.first = Math.min(g.first, m.first);
    g.last = Math.max(g.last, m.last);
    groups.set(gk, g);
  }
  for (const g of groups.values()) {
    const src = s.sources[g.source] || {};
    const named = mentions(g.ids[0]);
    if (g.first > 0 && now - g.first < NEW_DAYS * DAY && g.listed.length && !named)
      report.fresh.push({ source: g.source, family: g.family, ids: g.listed.sort(), first: g.first });
    // Only a complete list, itself recent, can say a family is gone. Forgetting is per family,
    // so a family whose variants change keeps its history while any variant is listed.
    const judge = src.complete !== false && now - src.lastOk < STALE_DAYS * DAY;
    if (judge && src.lastOk - g.last >= STALE_DAYS * DAY && named) report.stale.push({ source: g.source, family: g.family, last: g.last });
    if (judge && src.lastOk - g.last >= FORGET_DAYS * DAY && !named) for (const k of g.keys) delete s.models[k];
  }
  return { state: s, report };
}
