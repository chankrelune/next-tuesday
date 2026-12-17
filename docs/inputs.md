# Check an exported schedule

A check answers one question. Given a start expressed on the local clock and an agreement about recurrence, did the scheduler return the right instant?

Use UTF-8 JSON. Each array must contain at least one row. The default fixture is synthetic.

```json
[
  {
    "sample": {
      "local": "2026-10-25T01:30",
      "zone": "America/New_York",
      "intent": "wall",
      "weeks": 1
    },
    "scheduledUtc": "2026-11-01T05:30:00Z",
    "policy": { "target": "later" }
  }
]
```

| Field | Required form |
| --- | --- |
| `sample.local` | Local ISO date and time to the minute. Seconds and up to nine fractional digits are optional. Leave off the offset and zone. |
| `sample.zone` | A named time zone accepted by the installed Temporal implementation, for example `Australia/Lord_Howe`. |
| `sample.intent` | `wall` keeps the requested weekday and time. `elapsed` counts 168 hours per week. |
| `sample.weeks` | Integer from 1 to 104. The result is measured from the supplied origin. |
| `scheduledUtc` | The scheduler’s returned instant in UTC, ending with an uppercase `Z`. |
| `policy` | Optional object with `start` and/or `target`. Each choice must be `earlier` or `later`. An elapsed timer has no target choice. |

## How to read a result

- `pass` means the two instants are equal down to the nanosecond.
- `drift` means the observed instant differs. Positive minutes are late. The decimal minute field is for display. Use `driftNanoseconds`, a signed decimal string, for exact arithmetic.
- `review` means a start or target has no unique instant. Read `phase`, `kind` and both alternatives. Supply only the policy the product owner actually wants, then run the check again.

A **fold** repeats a local time. In the example above, the later occurrence is 06:30 UTC. The supplied result is 60 minutes early. A **gap** skips the requested time. The proposed alternatives shift the request backward or forward by the size of the jump. Neither alternative necessarily implements the product’s desired policy. Some products skip that week entirely. Leave the case unresolved if that is the policy under discussion.

For a wall recurrence, the target is derived from the originally requested local time even if the first occurrence needed to move. A timer starts from the selected instant. If both ends require a decision, resolve the start first.

## Run the check

```sh
node src/cli.mjs check --input fixtures/policy.json
node src/cli.mjs replay --zone Australia/Lord_Howe --year 2026
```

The first command reads an export, emits one JSON object with totals, and exits successfully on a valid check. A nonzero exit indicates an input or execution error. If a row is malformed, the diagnostic reports its one-based position. Callers who want a release check should inspect `failed` and `review`.

The second command is a standalone reproduction of the fixed Tuesday matrix for one year between 1970 and 2038. To reproduce the exact probes in an archived batch as well, use `npm run rebuild -- --from runs/recovery --index 1`.

## Data handling

The checker reads a local file and writes to standard output. Inputs and results can reveal a schedule. Omit names, titles, addresses, external IDs, private meeting URLs and tokens. Keep any local test file in the ignored `.local/` directory. The browser calculator accepts one synthetic example at a time and does not upload or persist it.

The synthetic matrix keeps a numeric comparison with Temporal’s compatible convention for historical continuity. The separate policy count flags non-unique targets, even when the scheduler happened to pick that default. An export check without an explicit choice returns `review` in that situation.
