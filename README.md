# agent-roster

A skill that tells **whichever coding agent loads it** what else is on your
machine: which agent CLIs are installed and logged in, what plan each is on,
how much quota is left, and how *you* want work routed between them. Then it
gives the agent a recipe for handing work over.

You pay for Claude, ChatGPT, Cursor, Gemini, maybe a local GPU. Each agent only
knows about itself, so you end up re-explaining your setup every session, and
subagents default to the invoking agent's own vendor. agent-roster fixes that
with one skill that works the same from Claude Code, Codex, Cursor, Antigravity
and anything else that reads `SKILL.md`.

```
## Live snapshot (2026-10-08 22:49 UTC; invoked from: Claude Code)

- **Claude Code**: 2.1.295
  - auth: subscription max (max_20x), per ~/.claude/.credentials.json
  - usage: 34% of 5h (resets in 61m), 10% of 7d (resets in 5.5d)
- **Codex CLI**: 0.162.0 (current)
  - accounts: `codex`: ChatGPT **plus**; 20% of 5h (resets in 3.0h), 4% of 7d | `CODEX_HOME=~/.codex-b codex`: not logged in
- **Cursor Agent CLI**: 2026.09.28 (+ Cursor IDE)
  - auth: ok, model calls work
- **Antigravity CLI (agy)**: 1.3.2
  - usage: Gemini Models: 97% of weekly limit left; Claude and GPT models: 100% left
- **Local models**: ollama: gemma3:4b; LM Studio: qwen3-coder-30b-a3b-instruct, …
  - gpu: VRAM 2.2 / 31.9 GiB used; a desktop session is running, so it shares the GPU

## My roster
### Routing: by task, relative to the model asking
| Task | Ranked targets | Rules |
| Review / second opinion | a vendor other than yours | same-vendor fallback is labelled "not independent" |
…
```

## What it does

- **Live probe** (`probe.mjs`, Node 18+, no dependencies, about a second when cached):
  - versions, plus duplicate installs on PATH (the classic "the update went to
    a copy I don't run" bug);
  - logins and plan tiers: Claude (credentials file or macOS Keychain, named
    as the source and flagged when that login expired long ago, and whether an
    API key means pay-as-you-go instead), Codex (every
    `CODEX_HOME`, so several ChatGPT accounts), Cursor (checks that model
    calls really work, not just `status`), Antigravity, Jules, Gemini CLI;
  - quota windows: Codex 5h/7d from its own session logs, Antigravity weekly
    pools, and Claude 5h/7d if you opt in;
  - local runtimes (ollama, LM Studio) and GPU memory;
  - Copilot, opencode, Aider, Goose, Amp, Qwen Code, Crush, Droid and Kiro are
    reported as present.
- **Model watch** (`modelwatch.mjs`): compares the models your CLIs offer
  (Codex's model cache for each account, `cursor-agent --list-models`,
  `agy models`, and the extra options in Claude Code's model picker) with the
  last run and with your roster. A new model family stays flagged for 7 days or
  until the roster names it. A family the roster names that its CLI hasn't
  listed for 14 days is flagged as possibly retired. A CLI seen for the first
  time lists, once, the families your roster doesn't name. You find out about
  new models from the tools you can actually use, not from remembering to read
  the news. It doesn't see models your CLIs don't offer yet.
- **Your roster** (`~/.config/agent-roster/roster.md`): what you pay for, your
  routing table, usage rules, and a track record of how delegated jobs went.
  Plain markdown that you and your agents both edit; the probe nudges when its
  "Last reviewed" date is more than 60 days old.
- **Routing by task *and* by who's asking**: a fast model (Flash, Haiku,
  Composer) escalates hard work, while a frontier model holding the context
  does it itself. Reviews always go to a different vendor.
- **Handoff recipes** (`handoff.md`): headless invocations for each CLI, with
  the gotchas we hit (e.g. `agy -p` must be the last flag).

## Does it work?

In the [eval suite](EVALS.md), Sonnet **with** the skill passed 24 of 24 runs
(loading on its own before delegating, cross-vendor review, knowing its own
tier, first-run onboarding, feedback after a misroute, bulk-work routing,
staying out of unrelated work); **without** it, 8 of 24. See
[EVALS.md](EVALS.md) for per-case numbers, method, and what the judge model
did to the scores.

## Install

```sh
npx skills add Meuwtex/agent-roster -g        # symlinks into every agent it finds
```

or by hand:

```sh
git clone https://github.com/Meuwtex/agent-roster ~/.agents/skills/agent-roster
ln -s ~/.agents/skills/agent-roster ~/.claude/skills/agent-roster   # Claude Code
ln -s ~/.agents/skills/agent-roster ~/.codex/skills/agent-roster    # Codex
ln -s ~/.agents/skills/agent-roster ~/.cursor/skills/agent-roster   # Cursor
```

Then ask any agent to "use agent-roster". The first time, it will offer to
create your roster from `roster.example.md`.

### Per-agent notes

| Agent | How it runs the probe |
|---|---|
| Claude Code | inline: the snapshot is injected when the skill loads (`allowed-tools` pre-approves the one command) |
| Codex CLI | runs `probe.mjs` itself (`$agent-roster` or by description) |
| Cursor Agent | runs it itself |
| Antigravity (`agy`) | headless `-p` can't ask permission, so run `agy` interactively once and choose "always allow" for the probe command |
| Others | any harness that reads `SKILL.md` and can run a shell command |

Tested on Linux (Arch) with Claude Code 2.1, Codex 0.162, Cursor Agent
2026.09 and agy 1.3, and on Windows 11 (Node 24, Git Bash) with Claude Code
2.1, where the inline snapshot and the nvidia-smi GPU line work; npm's `.cmd`
shims are handled (Node 18.20+ won't spawn them without a shell). macOS should
work, including the Keychain lookup for the Claude plan, but hasn't been run
there yet. CI runs the tests on all three with Node 18, 20 and 22.

## Configuration

`~/.config/agent-roster/` (or `$AGENT_ROSTER_CONFIG`):

| File | Purpose |
|---|---|
| `roster.md` | your roster; printed after the live snapshot |
| `config.json` | `{"claude_usage": false, "feedback": true}`: Claude usage lookup (opt-in), feedback offers (on until you say never) |
| `extras`, `extras.sh`, `extras.mjs`, `extras.cmd` | optional script; its output is appended (your own services, job runner, GPU notes…). `.mjs` runs under the probe's Node on every platform |

## Privacy and network

The probe reads local config and auth files to report **plan tiers and
quota**, and never prints tokens, emails or account ids (emails are redacted
from all output). Cached answers live in `~/.cache/agent-roster/` (mode 600),
as does the model watch's list of model ids seen (`models-seen.json`; delete it
to start the watch over).

Network calls it makes, all to the vendor's own service with your own login:

| Call | When | Cache |
|---|---|---|
| `npm view @openai/codex version` | Codex installed | 24h |
| `cursor-agent --list-models` | Cursor installed | 10 min |
| `agy models`, `agy -p /usage` | agy installed | 1h / 10 min |
| `jules remote list --repo` | Jules installed | 1h |
| `GET api.anthropic.com/api/oauth/usage` with your Claude Code token | **only if** `"claude_usage": true`; unofficial endpoint, may break | 5 min |

`--offline` skips all of them; `--fresh` ignores the cache.

## Feedback

When routing goes wrong (you correct a pick, or a handoff fails), the agent
asks once, in one line, whether to send a note about it to us. The note holds
agent names and versions, your routing table and track record, and a sentence
on what went wrong, with emails and home paths scrubbed. Say yes and it's filed
as a GitHub issue (or you get a prefilled link). Say "never" and it sets
`"feedback": false` and stops asking. It never asks about problems on your side,
such as a CLI that isn't logged in.

## Changes

See [CHANGELOG.md](CHANGELOG.md).

## Prior art

- [claudexor](https://github.com/razzant/claudexor): a full control plane
  that runs Codex/Claude/Cursor/OpenCode/Antigravity with multi-account quota
  rotation. Use it if you want one app to drive everything; agent-roster is the
  lightweight "what's around and what's left" layer for whichever agent you're
  already in.
- [agent-intern](https://github.com/TuTouPower/agent-intern): an MCP server
  that lets Claude Code delegate to Gemini, Codex, Copilot, Cursor and opencode.
- [avenoxskills](https://github.com/avenoxai/avenoxskills): its `limit` skill
  showed the Claude usage endpoint approach used here.

## License

MIT. Built with Claude Code (and smoke-tested by Codex, Cursor and Antigravity).
