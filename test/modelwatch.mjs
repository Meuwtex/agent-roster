// Model watch logic: new, variant, retired and first-seen sources, without touching the machine.
import { watchModels, family, rosterMentions, NEW_DAYS, STALE_DAYS } from "../modelwatch.mjs";

const DAY = 864e5, T0 = Date.UTC(2026, 11, 1);
let failed = 0;
const check = (name, cond, got) => { if (!cond) { failed++; console.error(`FAIL: ${name}\n  got: ${JSON.stringify(got)}`); } };

// family(): effort and speed suffixes fold into one family; version dots stay.
check("family strips suffixes", family("gpt-6-astra-xhigh-fast") === "gpt-6-astra", family("gpt-6-astra-xhigh-fast"));
check("family keeps versions", family("gpt-6.1-sol") === "gpt-6.1-sol", family("gpt-6.1-sol"));
check("family drops [1m]", family("claude-fable-5-2[1m]") === "claude-fable-5-2", family("claude-fable-5-2[1m]"));

// Roster mentions: by id, by another id of the family, or in prose.
const m = rosterMentions("Codex defaults to gpt-6.1-sol; Cursor has `gemini-4-neon-high`; Claude Opus 5.5 via agy.");
check("mention by id", m("gpt-6.1-sol"), true);
check("mention by family sibling", m("gemini-4-neon-low"), true);
check("mention in prose", m("claude-opus-5-5"), true);
check("no false mention", !m("gpt-6-sol"), true);

const roster = "Routing: gpt-6.1-sol for review. Old: gpt-5.6-luna.";

// First run: baseline only; unmentioned families listed once per source.
let r = watchModels(null, { Codex: ["gpt-6.1-sol", "gpt-6.3-astra", "gpt-5.6-luna"] }, roster, T0);
check("first run is a baseline", r.report.baseline === 3 && !r.report.fresh.length, r.report);
check("first run lists unmentioned", JSON.stringify(r.report.unmentioned) === JSON.stringify([{ source: "Codex", families: ["gpt-6.3-astra"] }]), r.report.unmentioned);

// Same list again: nothing to say.
r = watchModels(r.state, { Codex: ["gpt-6.1-sol", "gpt-6.3-astra", "gpt-5.6-luna"] }, roster, T0 + DAY);
check("unchanged list is quiet", !r.report.fresh.length && !r.report.stale.length && !r.report.unmentioned.length && !r.report.baseline, r.report);

// A new family appears: flagged with its ids; a new variant of a known family is not.
r = watchModels(r.state, { Codex: ["gpt-6.1-sol", "gpt-6.1-sol-xhigh", "gpt-6.3-astra", "gpt-5.6-luna", "gpt-7-nova", "gpt-7-nova-fast"] }, roster, T0 + 2 * DAY);
check("new family flagged", r.report.fresh.length === 1 && r.report.fresh[0].family === "gpt-7-nova" && r.report.fresh[0].ids.length === 2, r.report.fresh);
const afterNew = r.state;

// Once the roster mentions it, it stops being flagged.
r = watchModels(afterNew, { Codex: ["gpt-6.1-sol", "gpt-6.3-astra", "gpt-5.6-luna", "gpt-7-nova"] }, roster + " New: gpt-7-nova.", T0 + 3 * DAY);
check("roster mention silences", !r.report.fresh.length, r.report.fresh);

// Unmentioned, it stays flagged for NEW_DAYS, then goes quiet.
r = watchModels(afterNew, { Codex: ["gpt-6.1-sol", "gpt-6.3-astra", "gpt-5.6-luna", "gpt-7-nova"] }, roster, T0 + 2 * DAY + (NEW_DAYS - 1) * DAY);
check("still flagged inside the window", r.report.fresh.length === 1, r.report.fresh);
r = watchModels(r.state, { Codex: ["gpt-6.1-sol", "gpt-6.3-astra", "gpt-5.6-luna", "gpt-7-nova"] }, roster, T0 + 2 * DAY + (NEW_DAYS + 1) * DAY);
check("quiet after the window", !r.report.fresh.length, r.report.fresh);

// A family the roster names drops out of the list: flagged once it's been gone STALE_DAYS...
let s = r.state;
const later = T0 + 30 * DAY;
r = watchModels(s, { Codex: ["gpt-6.1-sol", "gpt-6.3-astra", "gpt-7-nova"] }, roster, later);
check("roster family gone long enough is stale", r.report.stale.length === 1 && r.report.stale[0].family === "gpt-5.6-luna", r.report.stale);
// ...but not when the CLI didn't answer this run (logged out, offline).
r = watchModels(s, {}, roster, later);
check("no stale verdict without an answer", !r.report.stale.length, r.report.stale);

// A source seen for the first time later (e.g. a CLI just logged in): baseline for it, not news.
r = watchModels(s, { Codex: ["gpt-6.1-sol"], Cursor: ["composer-3", "gemini-4-neon-high"] }, roster, later);
check("new source is not news", !r.report.fresh.some((f) => f.source === "Cursor"), r.report.fresh);
check("new source lists unmentioned once", r.report.unmentioned.length === 1 && r.report.unmentioned[0].families.length === 2, r.report.unmentioned);

if (failed) { console.error(`${failed} model-watch check(s) failed`); process.exit(1); }
console.log("ok: model watch");
