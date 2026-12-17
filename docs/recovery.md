# Recovery protocol (pull-the-plug test)

Next Tuesday verifies crash recovery using real OS `SIGKILL` signals against the same campaign engine that runs the overnight shift. The production workflow contains no fake timers, injected replies or special recovery branch.

## How the harness works

`tools/cut-power.mjs` launches four successive disposable worker processes against a fresh campaign workspace under `.state/cut-<id>/`. Each worker runs `src/campaign.mjs` with `--limit 3` against the configured local OpenAI-compatible loopback provider (`http://127.0.0.1:18746/v1`, model `default_model`) and optional offline Tirion executable (`NEXT_TUESDAY_TIRION`).

| Attempt | Boundary (`point`) | Durable state before `SIGKILL` | Verified on next process start |
| --- | --- | --- | --- |
| 1 | `effect` | Batch `#000000` `observations.json` written atomically; Omega checkpoint still at `['scout']`. | `observations.json` keeps identical byte size, SHA-256 and `mtime`; Scout node ID is preserved; batch `#000000` finishes without re-running observations. |
| 2 | `render` | Batch `#000001` ledger row appended and `recorded` event flushed; `progress.json` still at `count: 1`. | Restart reads the linked ledger (`reconcile.mjs`), advances `progress.json`, resumes at `#000002`, and leaves rows `0` and `1` byte-for-byte unchanged. |
| 3 | `checkpoint` | Batch `#000002` Omega checkpoint saved after `['scout', 'scan', 'triage']`. | Omega resumes at `reduce`; the `scout`, `scan` and `triage` node IDs match before and after the kill. |
| 4 | `normal` | No kill signal. | Worker exits with code `0`; `starts` is `[0, 0, 2, 2]`, `commits` is `[0, 1, 2]`, and all four PIDs are distinct. |

## Reproduce locally

Requires a POSIX system (macOS or Linux), Node 24 (see `.nvmrc`), and a trusted local loopback inference server at `http://127.0.0.1:18746/v1` serving `default_model`.

```sh
export TZ=UTC OMEGA_TELEMETRY_DISABLED=1 TIRION_OFFLINE=1 DO_NOT_TRACK=1
export NEXT_TUESDAY_TIRION="/absolute/path/to/tirion-launcher"
export LOCAL_MODEL_LABEL="Qwen2.5-Coder-1.5B-Instruct-4bit"

# Optional: bind the recovery run to the checked-out Git SHA
npm run cut-power -- --revision "$(git rev-parse HEAD)"
```

The command prints one JSON summary line per attempt followed by a final JSON summary containing `"name": "cut-..."` and `"verified": true`.

## What the archive verifier checks

When you freeze a recovery pack (`npm run freeze -- --run .state/OVERNIGHT --cut .state/cut-... --out runs/PACK`) and verify it (`npm run verify -- runs/PACK`), `report/recovery.mjs` and `report/validate.mjs` fail closed unless all of the following hold:

1. **Matching engine recipe**: `main.manifest.recipe === cut.manifest.recipe` — the recovery proof must come from the exact same engine, fixture, prompts and lockfile as the overnight run.
2. **Four distinct processes in chronological order**: every attempt PID is unique and positive; attempt start, journal `start`, interruption `hit.utc`, and process exit timestamps are strictly ordered without overlap.
3. **Exact boundary alignment**: the last journal event of each killed PID matches `effect` (`observations`), `recorded`, and `checkpoint` (`triage`), and its `index` and `utc` match the parent's `hit` record.
4. **Immutable artifacts across restarts**: `effectBefore` equals `effectAfter` (SHA-256, bytes and `mtime`); `committedBefore` equals `committedAfter` and matches the archived bytes of rows `0` and `1` in `rows.ndjson.gz`.
5. **Preserved Omega workflow identities**: `firstNode` matches row `0`'s Scout ID; `resumedNodes` (`scout`, `scan`, `triage`) match before and after the third kill and match row `2`'s recorded node IDs.
6. **Zero duplicate commits**: `starts` equals `[0, 0, 2, 2]`, `commits` equals `[0, 1, 2]`, and aggregate counts equal the verified ledger totals.

## Scope and honesty boundary

The separate recovery experiment proves crash recovery across three durable boundaries. It does not count toward the six-hour unattended work requirement, and its timestamps, counts and run ID are kept separate from the main shift.
