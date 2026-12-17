# Next Tuesday

**A weekly meeting should still be at nine. A seven-day timer should still run for 168 hours.**

New York, March 2026. Start both at 09:00 on Tuesday the 3rd. The next Tuesday at nine is only 167 hours away. A scheduler that adds 168 hours to everything gets the timer right and moves the meeting to ten.

Next Tuesday checks a scheduler’s returned UTC instants, reduces failures to minimal reproducers, invokes offline **Tirion** through a multi-agent **Omega** workflow, enforces live public **SonarQube Cloud** `main` quality gates, and renders a self-contained bilingual Morning Report for the maintainer on call. All bundled appointments are synthetic. The deliberately broken example lives in [fixtures/scheduler.mjs](fixtures/scheduler.mjs).

## Verified Night Shift evidence

- **SonarQube Cloud (`main`, unmodified built-in `Sonar way`):** [chankrelune_next-tuesday](https://sonarcloud.io/summary/overall?id=chankrelune_next-tuesday&branch=main) — **Passed**, Security **A (0)**, Reliability **A (0)**, Maintainability **A (0)**, **0** Security Hotspots, **95.6%** Coverage (**96.39%** New Code), **0.0%** Duplications.
- **Unattended 6+ hour continuous shift ([runs/shift-v2/](runs/shift-v2/)):** single start (`2026-12-17T07:17:21Z` → `13:24:24Z`), `reason=target-met`, `continuous=true`, **21,841,744 ms (`06:04:01`)** active work time, **8,157 batches**, **418 time zones**, **4,255,462 cases checked**, **208,089 time shifts**, **0 timer failures**, **2,702 / 2,702** affected batches locally verified (**0 remaining**), **2** automatic mid-shift Omega checkpoint retries, **1,449** target-time policy questions (`197` gaps, `1,252` folds).
- **Pull-the-plug `SIGKILL` recovery ([runs/shift-v2/cut/](runs/shift-v2/cut/)):** separate run on the exact same frozen revision (`340facd`) and engine recipe; 4 distinct OS PIDs, 3 real `SIGKILL` signals across `effect`, `render`, and `checkpoint` boundaries, `starts=[0,0,2,2]`, `commits=[0,1,2]`, identical file `mtime`/SHA-256 and preserved Omega node IDs.
- **Live SonarQube `main` gate coupling ([runs/gate-pass/](runs/gate-pass/) & [runs/gate-hold/](runs/gate-hold/)):** two separate runs using real read-only `sonarcloud.io` captures showing `HOLD` (`56e655ad`, `new_coverage: ERROR`) suppressing Tirion repair (`held=3, patch=null`) and `PASS` (`b9d7a3ea`, all 6 conditions `OK`) permitting reviewed candidate replay (`held=0, Merge: None`).

## Start with a two-row export

Use the Node release in [.nvmrc](.nvmrc) (`24.13.1`) and npm. Run the following from the repository root without accounts, model weights or a calendar:

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run --silent export-check -- --input fixtures/export.json
npm run --silent export-check -- --input fixtures/policy.json
```

| File | Pass | Drift | Needs a decision |
| --- | ---: | ---: | ---: |
| [export.json](fixtures/export.json) | 1 | 1 | 0 |
| [policy.json](fixtures/policy.json) | 1 | 1 | 1 |

The two rows in `export.json` share the same UTC answer; only the timer is right. `policy.json` asks the harder question: New York has **two** occurrences of `01:30` on November 1, 2026 (`05:30Z` and `06:30Z`). Choose the later one and a previously passing reminder arrives an hour early. See [docs/inputs.md](docs/inputs.md).

## Check the evidence yourself

```sh
# Verify the 6+ hour continuous shift and paired SIGKILL recovery proof
npm run verify -- runs/shift-v2

# Rebuild batch #000000 (America/New_York 2026) from scratch and compare full SHA-256 digests
npm run rebuild -- --from runs/shift-v2 --index 0

# Render the self-contained offline bilingual Morning Report
npm run report -- --from runs/shift-v2 --to .local/morning-en.html --lang en
```

Open `.local/morning-en.html` in any modern browser. Switch between English and Chinese inside the report. The embedded calculator runs the exact same `src/export-check.mjs` code as the CLI, with zero network access (`connect-src 'none'`).

[Run index](runs/README.md) · [Tirion drafts and review provenance](runs/authoring/README.md) · [Recovery protocol](docs/recovery.md) · [Run a new shift](docs/operations.md)

## What happens while the crew works

| Omega node | What it contributes |
| --- | --- |
| Scout | Inspects every time-zone transition (`getTimeZoneTransition`) and chooses an extra probe route. |
| Scan | Runs fixed Tuesday controls (1, 4, 13, 26 weeks) plus extra probes; a separate native `Date` worker cross-checks the calendar math. |
| Triage | Routes failures to reduction or triggers a timer control. |
| Reduce | Finds the shortest failing horizon per drift size with a paired timer check. |
| Reviewer | Requests a repair only when checks agree and the SonarQube quality gate is not blocking. |
| Repair | Calls offline Tirion (`src/repair.mjs`) with tools denied; a fixed-vocabulary sticky tokenizer (`src/proposal.mjs`) matches only a pre-reviewed implementation (`src/candidate.mjs`), never executing model text, and replays the affected batch. |
| Editor | Classifies the handover label; any disagreement with the numbers stays visible. |

The four LLM agents (**Scout**, **Triage**, **Reviewer**, **Editor**) alternate with three deterministic tools (**Scan**, **Reduce**, **Repair**) on a durable checkpointed [Omega workflow](src/session.mjs) (`@future-agi/omega-core` 1.4.2). No model response is ever evaluated as JavaScript, and nothing is auto-merged or pushed.

## Test the code

```sh
npm test
npm run coverage
```

The suite covers calendar recurrence, ambiguous starts and targets, export checking, a real Omega workflow runner with loopback provider, mid-graph checkpoint resumption, lock ownership, crash reconciliation, archive verification, CLI path confinement, report CLIs, public SonarQube gate capture, and all 10 Morning Report UI modules.

## Credits and scope

Offline **Tirion** (`0.4.0.980`, local `Qwen2.5-Coder-1.5B-Instruct-4bit`, tool access disabled) drafted the core scheduler lab, workflow modules, tests and Round 2 quality-gate hardening helpers. **OpenAI Codex** assisted with initial design, integration, review, testing and the bilingual report. **Google Antigravity** assisted with code auditing, SonarQube quality-gate remediation, full UI/CLI test coverage, schema-2 operational runs, verification and final packaging. See [development records](runs/authoring/README.md) for the exact separation between raw Tirion drafts and reviewed code. The project uses Future AGI Omega, the Temporal polyfill and esbuild. No model weights, provider secrets or real calendar records ship with this repository.

This is a synthetic regression lab. Human review remains required for user-facing time-zone policies, quality gates and any change to a production scheduler.
