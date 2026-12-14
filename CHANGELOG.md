# Changelog

## Unreleased (0.2.1)

- **Claude plan** (#4): the plan line names where it was read from
  (`~/.claude/.credentials.json` or the macOS Keychain) and shows how long ago
  that login expired. A login expired more than 7 days ago is marked "may be
  stale"; one with no expiry reads as "saved login, age unknown". `SKILL.md`
  now says that when the snapshot's Claude plan differs from the roster, the
  agent asks the user instead of correcting either. Before, a tier left behind
  by another install was shown as live.
- **Cached failures**: a Cursor, Antigravity or Jules failure served from the
  cache says how old it is and to rerun with `--fresh`, so a failure that has
  since been fixed isn't reported as current.

## 0.2.0 (2026-12-14)

- **Windows works.** npm installs CLIs (`codex`, `gemini`, `copilot`, …) as
  `.cmd` shims, and Node 18.20+ refuses to spawn those without a shell
  (`spawn EINVAL`), so every such CLI showed as "version unknown" or broken.
  The probe now runs them through `cmd.exe`. Also on Windows: the smoke test
  really runs against an empty home (`os.homedir()` ignores `HOME` there),
  the GPU line notes the desktop session, and `extras.mjs` / `extras.cmd` are
  accepted next to `extras.sh`.
- **Claude Code**: an API key (`ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` or
  `apiKeyHelper`) is reported as pay-as-you-go billing, since it changes the
  routing math; the default model from `settings.json` is shown; with no
  credentials file the macOS Keychain entry is read (untested on a Mac). The
  version no longer carries the "(Claude Code)" suffix.
- **Model watch** (`modelwatch.mjs`): the snapshot flags a model family a CLI
  starts offering (for 7 days, or until the roster names it), a family the
  roster names that its CLI hasn't listed for 14 days, and, once, what a newly
  seen CLI offers that the roster doesn't mention. `--no-watch` skips it.
- **Routing**: the skill now also picks how a job runs, watched or headless,
  and `handoff.md` has the interactive form of each recipe plus the Codex
  `--search` and `-C` gotchas.
- **Cursor**: a logged-out `cursor-agent` (it prints "You are not
  authenticated" and exits 0) is reported as broken instead of ok.
- **Roster**: a one-line nudge when "Last reviewed" is more than 60 days old.
- **Feedback**: a draft lists agent names and versions only, so model watch
  and `extras` lines no longer land in it; building one doesn't use up the
  model watch's shown-once lines; and the `--send` command it prints quotes
  the script path.
- **Tests and CI**: fixture tests with fake CLIs and fake auth/session files
  cover the Codex, Claude and Cursor parsers, the outdated check, the roster
  nudge, the model watch and the feedback draft; GitHub Actions runs them on
  Linux, macOS and Windows with Node 18, 20 and 22.

## 0.1.0 (2026-10-10)

- First release: live probe, personal roster, handoff recipes, feedback flow,
  and the `claude plugin eval` suite.
