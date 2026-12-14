// Model watch logic: new, variant, retired, replayed and first-seen sources, without touching the machine.
import { watchModels, family, rosterMentions, NEW_DAYS, STALE_DAYS } from "../modelwatch.mjs";

const DAY = 864e5, T0 = Date.UTC(2026, 11, 1);
let failed = 0;
const check = (name, cond, got) => { if (!cond) { failed++; console.error(`FAIL: ${name}\n  got: ${JSON.stringify(got)}`); } };
const at = (day, ids, extra = {}) => ({ ids, at: T0 + day * DAY, ...extra });
const run = (state, day, current, roster) => watchModels(state, current, roster, T0 + day * DAY);

// family(): effort and speed suffixes fold into one family; version dots stay.
check("family strips suffixes", family("gpt-6-astra-xhigh-fast") === "gpt-6-astra", family("gpt-6-astra-xhigh-fast"));
check("family keeps versions", family("gpt-6.1-sol") === "gpt-6.1-sol", family("gpt-6.1-sol"));
check("family drops [1m]", family("claude-fable-5-2[1m]") === "claude-fable-5-2", family("claude-fable-5-2[1m]"));

// Roster mentions: by id, by another id of the family, or in prose; not by a longer version.
const m = rosterMentions("Codex defaults to gpt-6.1-sol; Cursor has `gemini-4-neon-high` and grok-4.7; Claude Opus 5.5 via agy.");
check("mention by id", m("gpt-6.1-sol"), true);
check("mention by family sibling", m("gemini-4-neon-low"), true);
check("mention in prose", m("claude-opus-5-5"), true);
check("no false mention", !m("gpt-6-sol"), true);
check("a longer version doesn't name a shorter one", !m("grok-4"), true);

const roster = "Routing: gpt-6.1-sol for review. Old: gpt-5.6-luna.";
const base = ["gpt-6.1-sol", "gpt-6.3-astra", "gpt-5.6-luna"];

// First run: baseline only; unmentioned families listed once per source.
let r = run(null, 0, { Codex: at(0, base) }, roster);
check("first run is a baseline", r.report.baseline === 3 && !r.report.fresh.length, r.report);
check("first run lists unmentioned", JSON.stringify(r.report.unmentioned) === JSON.stringify([{ source: "Codex", families: ["gpt-6.3-astra"] }]), r.report.unmentioned);
const s0 = r.state;

// Same list again: nothing to say.
r = run(s0, 1, { Codex: at(1, base) }, roster);
check("unchanged list is quiet", !r.report.fresh.length && !r.report.stale.length && !r.report.unmentioned.length && !r.report.baseline, r.report);

// A new family appears: flagged with its ids; a new variant of a known family is not.
r = run(r.state, 2, { Codex: at(2, [...base, "gpt-6.1-sol-xhigh", "gpt-7-nova", "gpt-7-nova-fast"]) }, roster);
check("new family flagged", r.report.fresh.length === 1 && r.report.fresh[0].family === "gpt-7-nova" && r.report.fresh[0].ids.length === 2, r.report.fresh);
const sNew = r.state;

// It stays flagged on a cache replay (no newer list) inside the window.
r = run(sNew, 3, { Codex: at(2, [...base, "gpt-7-nova"]) }, roster);
check("still flagged on a replay", r.report.fresh.length === 1, r.report.fresh);

// Once the roster mentions it, it stops being flagged.
r = run(sNew, 3, { Codex: at(3, [...base, "gpt-7-nova"]) }, roster + " New: gpt-7-nova.");
check("roster mention silences", !r.report.fresh.length, r.report.fresh);

// Unmentioned, it stays flagged for NEW_DAYS, then goes quiet.
r = run(sNew, 2 + NEW_DAYS - 1, { Codex: at(2 + NEW_DAYS - 1, [...base, "gpt-7-nova"]) }, roster);
check("still flagged inside the window", r.report.fresh.length === 1, r.report.fresh);
r = run(r.state, 2 + NEW_DAYS + 1, { Codex: at(2 + NEW_DAYS + 1, [...base, "gpt-7-nova"]) }, roster);
check("quiet after the window", !r.report.fresh.length, r.report.fresh);

// A family the roster names drops out of a fresh, complete list: stale after STALE_DAYS.
let s = run(s0, 1, { Codex: at(1, ["gpt-6.1-sol", "gpt-6.3-astra"]) }, roster).state; // luna last listed day 0
r = run(s, STALE_DAYS + 1, { Codex: at(STALE_DAYS + 1, ["gpt-6.1-sol", "gpt-6.3-astra"]) }, roster);
check("roster family gone long enough is stale", r.report.stale.length === 1 && r.report.stale[0].family === "gpt-5.6-luna", r.report.stale);
// ...not when the CLI didn't answer this run and its last answer is old (logged out for weeks).
r = run(s, 40, {}, roster);
check("no stale verdict from an old answer", !r.report.stale.length, r.report.stale);
// ...not from a cache replay: a replayed day-1 list can't move timestamps.
r = run(s0, 16, { Codex: at(0, ["gpt-6.1-sol"]) }, roster);
check("a replay retires nothing", !r.report.stale.length && r.state.models["Codex\tgpt-6.1-sol"].last === T0, r.report.stale);

// A CLI that answers with an empty list can still retire what the roster names.
r = run(s0, STALE_DAYS + 1, { Codex: at(STALE_DAYS + 1, []) }, roster);
check("an empty answer can retire", r.report.stale.some((g) => g.family === "gpt-5.6-luna"), r.report.stale);

// A partial source (Claude's picker extras) adds models but never retires them.
let p = run(null, 0, { "Claude Code": at(0, ["claude-opus-5-5"], { complete: false }) }, "Claude Opus 5.5").state;
r = run(p, STALE_DAYS + 1, { "Claude Code": at(STALE_DAYS + 1, ["claude-fable-5-2"], { complete: false }) }, "Claude Opus 5.5");
check("partial source never retires", !r.report.stale.length, r.report.stale);
check("partial source still adds", r.report.fresh.some((f) => f.family === "claude-fable-5-2"), r.report.fresh);

// Variants churning inside a family for months don't make it "new" again.
let c = run(null, 0, { Codex: at(0, ["gpt-6-astra-high"]) }, "").state;
c = run(c, 89, { Codex: at(89, ["gpt-6-astra-low"]) }, "").state;
r = run(c, 95, { Codex: at(95, ["gpt-6-astra-low"]) }, "");
check("variant churn isn't news", !r.report.fresh.length, r.report.fresh);

// A source seen for the first time later (e.g. a CLI just logged in): baseline for it, not news.
r = run(s0, 3, { Codex: at(3, base), Cursor: at(3, ["composer-3", "gemini-4-neon-high"]) }, roster);
check("new source is not news", !r.report.fresh.some((f) => f.source === "Cursor"), r.report.fresh);
check("new source lists unmentioned once", r.report.unmentioned.length === 1 && r.report.unmentioned[0].families.length === 2, r.report.unmentioned);

if (failed) { console.error(`${failed} model-watch check(s) failed`); process.exit(1); }
console.log("ok: model watch");
