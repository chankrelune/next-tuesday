# Next Tuesday

**A weekly meeting should still be at nine. A seven-day timer should still run for 168 hours.**

New York, March 2026. Start both at 09:00 on Tuesday the 3rd. The next Tuesday at nine is only 167 hours away. A scheduler that adds 168 hours to everything moves the meeting to ten.

Next Tuesday checks a scheduler’s returned UTC instants, reduces a failure to a small example, and records what a maintainer can decide in the morning. All bundled appointments are fictional. The deliberately broken example lives in [fixtures/scheduler.mjs](fixtures/scheduler.mjs).

## Start with a two-row export

Use the Node release in [.nvmrc](.nvmrc) and npm. Run the following from the repository root. The package install reads the lockfile. The checks below run locally without accounts, model weights or a calendar.

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run --silent export-check -- --input fixtures/export.json
npm run --silent export-check -- --input fixtures/policy.json
```

| File | Pass | Drift | Needs a decision |
| --- | ---: | ---: | ---: |
| [export.json](fixtures/export.json) | 1 | 1 | 0 |
| [policy.json](fixtures/policy.json) | 1 | 1 | 1 |

The two rows in the first file have the same UTC answer. Only the timer is right. The second file asks a harder question. New York has **two** occurrences of 01:30 on November 1. The first is 05:30 UTC. Choose the second and a previously plausible reminder is an hour early. See the [input contract](docs/inputs.md) for the exact choice rules.

## Check the evidence yourself

The separate [three-job recovery experiment](runs/recovery/) is small enough for a first look. It uses four worker processes. The parent kills three. Jobs 0, 1 and 2 each appear once in the ledger.

```sh
npm run verify -- runs/recovery
npm run rebuild -- --from runs/recovery --index 0
npm run report -- --from runs/recovery --to morning.html
```

Open `morning.html` in a current browser. Switch between English and Chinese inside the report. A local calculator uses the same code as the export check. The page has no network access and needs no server. The build refuses to overwrite an existing output file.

`rebuild` checks the archive, walks the selected batch again and compares the two full result digests. The New York batch has 518 measured cases, 73 time differences and zero differences after the candidate replay. Two start requests are set aside. One destination still needs a policy. A green numeric comparison alone cannot decide which occurrence a person intended.

[Run index](runs/README.md) · [Tirion drafts and integration notes](runs/authoring/README.md) · [Recovery protocol](docs/recovery.md) · [Run a new shift](docs/operations.md)

## What happens while the crew works

| Omega node | What it contributes |
| --- | --- |
| Scout | Selects an extra day and time to probe from offsets in the zone. |
| Scan | Runs fixed Tuesday controls and the extra samples. A native Date worker in a separate process checks the calendar calculation. |
| Triage | Chooses where to look first. A clean vote triggers a timer control if available. |
| Reduce | Finds a shorter reproducer per drift size, with a paired timer. |
| Reviewer | Can request a repair. A blocked gate or disagreement prevents it. |
| Repair | Asks offline Tirion about the seeded scheduler. Only a recognized choice can select an inspected local function. Rechecks the affected batch. |
| Editor | Proposes a handover label. A disagreement with the numbers stays visible. |

The four language-model agents (Scout, Triage, Reviewer and Editor) run between deterministic tools on an [Omega workflow](src/session.mjs). [Tirion](src/repair.mjs) gets a bounded question and no tools. No model response is evaluated as JavaScript. No code is merged or pushed by the lab.

## Where the counts come from

Each batch is a distinct zone and year. Every Tuesday at 09:00 is paired with a timer at 1, 4, 13 and 26 weeks. The scout adds a one-week pair per Tuesday on a different weekday. Historical and future cases use the recorded time-zone database. Native Date and Temporal share its rules, so their agreement cannot rule out a database error. The evidence records the exact tested prefix of the queue.

The [original experiment](runs/README.md) and the current checker have separate versioned records. The original default could quietly select a repeated local time. The checker now asks for a policy. The report exposes those questions alongside the original scores and preserves the original rows.

## Test the code

```sh
npm test
npm run coverage
```

The tests cover the clock, exported data, a real Omega runner with a loopback test provider, crash windows, repair restrictions, archived evidence and the public gate reader using fixtures. Test replies and test quality-gate data are confined to tests. The Node coverage report covers loaded modules in the configured file set. The browser and real-process experiments are separate checks.

## Credits and scope

Tirion helped plan, author and refine the scheduler lab, agent workflow, persistence, recovery helpers and tests (both Round 1 engine baseline and Round 2 quality hardening). Its local provider used Qwen2.5-Coder-1.5B-Instruct-4bit. OpenAI Codex assisted with initial design, integration, review, testing, the bilingual morning report and preview materials. Google Antigravity assisted with code auditing, SonarQube quality-gate hardening, test coverage expansion, schema-2 operational runs, verification and final packaging. See [development records](runs/authoring/README.md) for the exact division between raw Tirion drafts and reviewed code. The project uses Future AGI Omega, the Temporal polyfill and esbuild. No model weights, provider secrets or calendar records ship with this source.

This is a regression lab. Use synthetic or de-identified data. Human review remains necessary for user-facing time-zone policy, external quality checks and any change to a scheduler.
