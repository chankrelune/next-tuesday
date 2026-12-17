# Run index

Every archived run in `runs/` is self-contained, verified by `npm run verify -- <dir>`, and kept strictly separate from every other run. Counts, timestamps, Git revisions, engine recipes and SonarQube quality-gate captures are never merged or backfilled across experiments.

## Published archives

| Directory | Schema | Revision | Gate at run start | Scope & verified result |
| --- | :---: | --- | --- | --- |
| [authoring/](authoring/README.md) | — | `a25a03b` & `5bcc9be` | — | Selected offline Tirion development drafts (34 Round 1 baseline modules + 4 Round 2 hardening modules), exact prompts, raw responses, SHA-256 digests and syntax audit. |
| [shift-v2/](shift-v2/) | 2 | `340facd` | `MISSING` (local run before public gate capture) | **Continuous 6+ hour unattended run** (`2026-12-17T07:17:21Z` → `13:24:24Z`, single start, `reason=target-met`, `continuous=true`): **8,157 batches**, **418 time zones**, **20 start years**, **4,255,462 cases**, **208,089 time shifts**, **0 timer failures**, **21,841,744 ms (`06:04:01`) active time**, **2,702 / 2,702** affected batches locally verified (**0 remaining**), **2** automatic mid-shift Omega retries, **0** held batches, **1,449** target-time policy questions (`197` gaps, `1,252` folds). Includes paired schema-2 `SIGKILL` recovery proof under [shift-v2/cut/](shift-v2/cut/) (`cut-41942e0f-47c`, same `340facd` revision & recipe, 4 PIDs, `starts=[0,0,2,2]`, `commits=[0,1,2]`, 1,556 cases). |
| [gate-pass/](gate-pass/) | 2 | `d3e60f8` | **`PASS`** (`sonarcloud.io` analysis `b9d7a3ea`) | **Live public SonarQube `main` PASS control** (3 batches, 1,556 cases): verified public capture (`chankrelune_next-tuesday`, unmodified `Sonar way`, all 6 conditions `OK`, `ignoredConditions=false`, `7,456` NCLOC) sets `gatePolicy.action=REVIEW_ONLY`; Reviewer invokes offline Tirion, matches `start.add({ days: 7 * weeks })`, and locally verifies affected batches (`held=0`, `Merge: None`). |
| [gate-hold/](gate-hold/) | 2 | `7e45c5d` | **`HOLD`** (`sonarcloud.io` analysis `56e655ad`) | **Live public SonarQube `main` HOLD control** (3 batches, 1,556 cases): genuine earlier public capture where unmodified `Sonar way` failed on `new_coverage` (`56.3% < 80%`) sets `gatePolicy.blocked=true, action=REVIEW_METRICS`; Omega feeds the failing metric count to Reviewer, **suppresses Tirion repair**, and holds all 3 batches (`held=3`, `patch=null`). |
| [recovery/](recovery/) | 1 | `a25a03b` | `MISSING` | Historical schema-1 three-batch `SIGKILL` recovery baseline (`cut-e82f0b22-630`, 3 batches, 1,556 cases, 4 PIDs, `starts=[0,0,2,2]`, `commits=[0,1,2]`). Preserved for schema-1 backward-compatibility tests. |

## Verify and rebuild any archive

```sh
# Validate the 6+ hour continuous shift and its paired SIGKILL recovery proof
npm run verify -- runs/shift-v2

# Validate both live SonarQube main-gate coupled experiments
npm run verify -- runs/gate-pass
npm run verify -- runs/gate-hold

# Recompute batch #000000 (America/New_York 2026) from scratch and compare SHA-256 digests
npm run rebuild -- --from runs/shift-v2 --index 0

# Independently sweep every wall-clock destination for ambiguous gaps & folds
npm run boundaries -- --from runs/shift-v2 --out .local/questions.json

# Render a self-contained offline bilingual Morning Report (English or Chinese)
npm run report -- --from runs/shift-v2 --to .local/morning-en.html --lang en
npm run report -- --from runs/shift-v2 --to .local/morning-zh.html --lang zh
```
