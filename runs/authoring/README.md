# Building the first engine with Tirion

These are selected working drafts. The final implementation includes edits and additional code. A raw model answer can be incomplete or wrong. Never run code from a transcript.

The project used Tirion in offline mode with a local Qwen2.5-Coder-1.5B-Instruct-4bit model. Tool access was disabled. Structured prompts specified interfaces, constraints and sometimes individual expressions. Ask and Build refer to CLI modes. Integration, tests, error handling and the report used OpenAI Codex in Round 1 and Google Antigravity in Round 2 (SonarQube quality-gate hardening, full UI/resumption coverage and schema-2 operations).

The file [drafts.ndjson](drafts.ndjson) preserves the submitted text, returned text, mode, usage counters, UTC start and finish for each selected draft. There is one JSON object per line. The numeric labels refer to a larger development log. They skip discarded experiments. Launcher metadata, session identifiers, machine paths, account information and the unedited process logs stay off the public repository.

The two text digests cover the exact UTF-8 prompt and response. The source digest refers to the private raw log. The file digests refer to the extracted fenced block and the reviewed file at engine revision `a25a03bd7ad5f4b8ae3285bd40eec89a0acde0da`. An edited file includes even a change in spacing or a formatter pass. These hashes support integrity checks. They are not a signed attestation.

## Start here

* Draft 04 proposes the crew. Drafts 09, 16 and 17 develop the graph, provider and resumption path.
* Drafts 05, 14 and 19 separate wall time from elapsed time and turn an observed shift into a test.
* Drafts 11, 18, 31 and 33 cover atomic storage, a linked ledger and repeat-safe effects.
* Draft 43 proposes the small reviewed function. The later live request from Omega is recorded separately in the run pack.

## What changed on review

The selected work spans 32 source modules, a development plan and a test file. Drafts 05 and 19 supplied the recurrence logic and case enumeration. Edits included invalid-horizon errors, actually using each Tuesday and the intended 1/4/13/26-week horizons. Draft 11 supplied the atomic JSON write. Review added a private directory mode, exclusive creation and a terminating newline. Drafts 16 and 17 supplied the provider and graph runner. Integration restricted the endpoint, attached a durable Omega journal and kept workflow identities on restart.

For a conservative comparison, [syntax.json](syntax.json) reports the outcome of parsing the fenced response and the source module with Acorn in module mode, ignoring only source positions and raw literal spelling. Two blocks have identical bytes. One additional function has the same parsed structure. The remaining files all underwent changes, including six drafts rejected as modules by the parser. These classifications are about complete files, not a percentage of authorship.

## Draft index

| ID | UTC on 17 Dec 2026 | Mode | Target at the run revision | Reviewed file |
| --- | --- | --- | --- | --- |
| 04 | 03:34:27 – 03:34:50 | ask | `docs/initial-plan.json` | Same bytes |
| 05 | 03:34:51 – 03:35:07 | build | `src/clock.mjs` | Edited |
| 09 | 03:35:52 – 03:36:06 | build | `src/workflow.mjs` | Edited |
| 11 | 03:37:02 – 03:37:22 | ask | `src/store.mjs` | Edited |
| 13 | 03:37:40 – 03:38:09 | ask | `test/clock.test.mjs` | Edited |
| 14 | 03:38:27 – 03:38:47 | ask | `src/matrix.mjs` | Edited |
| 16 | 03:38:55 – 03:39:09 | ask | `src/runtime.mjs` | Edited |
| 17 | 03:39:11 – 03:39:29 | ask | `src/run.mjs` | Edited |
| 18 | 03:39:31 – 03:39:44 | ask | `src/ledger.mjs` | Edited |
| 19 | 03:40:53 – 03:41:09 | ask | `src/slots.mjs` | Edited |
| 23 | 03:41:49 – 03:42:06 | ask | `src/survey.mjs` | Edited |
| 24 | 03:42:31 – 03:42:44 | ask | `src/summary.mjs` | Edited |
| 25 | 03:42:46 – 03:42:53 | ask | `src/mission.mjs` | Edited |
| 26 | 03:42:54 – 03:43:05 | ask | `src/crew.mjs` | Edited |
| 27 | 03:43:07 – 03:43:15 | ask | `src/graph.mjs` | Edited |
| 28 | 03:43:16 – 03:43:25 | ask | `src/choice.mjs` | Edited |
| 29 | 03:48:04 – 03:48:16 | ask | `src/profile.mjs` | Edited |
| 30 | 03:48:18 – 03:48:26 | ask | `src/native.mjs` | Edited |
| 31 | 03:48:28 – 03:48:35 | ask | `src/cache.mjs` | Edited |
| 32 | 03:48:36 – 03:48:51 | ask | `src/audit.mjs` | Edited |
| 33 | 03:48:54 – 03:49:28 | ask | `src/chain.mjs` | Edited |
| 34 | 03:49:30 – 03:49:48 | ask | `src/overview.mjs` | Edited |
| 36 | 03:50:55 – 03:50:58 | ask | `src/gate.mjs` | Edited |
| 37 | 03:51:01 – 03:51:08 | ask | `src/classify.mjs` | Edited |
| 38 | 03:51:11 – 03:51:30 | ask | `src/zones.mjs` | Edited |
| 39 | 03:51:33 – 03:51:55 | ask | `src/minimize.mjs` | Edited |
| 43 | 03:52:39 – 03:52:45 | ask | `src/candidate.mjs` | Edited |
| 44 | 03:52:48 – 03:53:01 | ask | `src/request.mjs` | Edited |
| 45 | 03:53:02 – 03:53:14 | ask | `src/samples.mjs` | Edited |
| 46 | 03:55:48 – 03:56:09 | ask | `src/ambiguity.mjs` | Edited |
| 47 | 03:56:11 – 03:56:20 | ask | `src/time.mjs` | Edited |
| 49 | 03:57:10 – 03:57:22 | ask | `src/log.mjs` | Same bytes |
| 50 | 03:57:27 – 03:57:41 | ask | `src/years.mjs` | Edited |
| 51 | 03:57:44 – 03:57:57 | ask | `src/running.mjs` | Edited |

## Round 2 hardening drafts (`drafts-v2.ndjson`)

After the Round 1 baseline (`a25a03bd7ad5f4b8ae3285bd40eec89a0acde0da`), offline Tirion with local Qwen2.5-Coder-1.5B-Instruct-4bit drafted targeted v2 quality-gate, recovery-revision, security-guard and resumption-test updates recorded in [drafts-v2.ndjson](drafts-v2.ndjson). As in Round 1, every draft underwent manual engineering review before integration.

| ID | Mode | Target | Review outcome |
| --- | --- | --- | --- |
| `v2-01b` | ask | `report/boundaries.mjs` | Edited — kept `slotSpec()`/`slots()` structure, restored Temporal `PlainDate` comparison and stepping |
| `v2-03` | ask | `tools/cut-power.mjs` | Edited — kept `parseRevision()`/`buildRunArgs()`, removed self-import and supported both `--revision` forms |
| `v2-04b` | ask | `test/run-resume.test.mjs` | Edited — fixed imports, expanded mid-graph Omega resume, failure, cut-power and `sonar.mjs` tests |
| `v2-05` | ask | `src/request.mjs` | Edited — integrated `isAbsolute(executable)` guard while preserving spawn options and JSONL parsing |

