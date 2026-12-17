# Run index

Every archived run in `runs/` is self-contained, verified by `npm run verify -- <dir>`, and kept separate from every other run. Counts, timestamps, revisions and quality-gate captures are never merged across different engine versions or experiments.

## Published archives

| Directory | Schema | Scope | Status |
| --- | :---: | --- | --- |
| [authoring/](authoring/README.md) | — | Selected offline Tirion development drafts (Round 1 engine baseline & Round 2 v2 hardening), prompts, SHA-256 digests and syntax audit. | Included |
| [recovery/](recovery/) | 1 | Historical three-batch `SIGKILL` recovery baseline from engine revision `a25a03bd7ad5f4b8ae3285bd40eec89a0acde0da` (3 batches, 1,556 cases, 4 PIDs, `starts=[0,0,2,2]`, `commits=[0,1,2]`). Preserved for schema-1 backward-compatibility tests. | Included |

New schema-2 archives (the continuous 6+ hour overnight shift paired with its matching schema-2 `SIGKILL` recovery proof, plus the independent public SonarQube `main`-gate short run) are exported into fresh directories under `runs/` using `npm run freeze` and verified with `npm run verify`.

## Verify and rebuild any archive

```sh
# Validate ledger hash chain, journal events, counters, proposal digests and recovery stamps
npm run verify -- runs/recovery

# Recompute one batch from scratch and compare original & candidate digests
npm run rebuild -- --from runs/recovery --index 0

# Independently sweep every wall-clock destination for ambiguous local times
npm run boundaries -- --from runs/recovery --out .local/boundaries.json

# Render a self-contained offline bilingual Morning Report
npm run report -- --from runs/recovery --to .local/morning.html --lang en
```
