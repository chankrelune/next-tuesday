# Running a shift

## Bring a local model

Use Node 24.13.1, npm and a POSIX machine. The reference machine reported ICU 78.2 and tzdata 2025c. Set `TZ=UTC` and install with `npm ci --ignore-scripts --no-audit --no-fund`. Run the following commands from the repository root in a fresh, private working directory.

1. Start a trusted local server that supports the OpenAI Chat Completions wire format. The default setup expects `http://127.0.0.1:18746/v1` and model ID `default_model`. Use a service that does its own inference locally. No API key is needed by this project. Omega accepts only an exact IPv4 loopback endpoint and rejects redirects.
2. Install Tirion under its applicable terms. The recorded version was `0.4.0.980`. Configure its Ask role to use the same local provider. A [minimal profile](local-profile.example.toml) shows the settings in a fresh, dedicated Tirion home. Keep it separate from any everyday account or existing profile. Use your own supported installation and leave the server running during the test.
3. Point `NEXT_TUESDAY_TIRION` to the absolute path of the local Tirion executable or a trusted launcher. A launcher must preserve the working directory and arguments and pass standard input and output unchanged. Use a clean home directory with no credentials. Offline mode, a tool deny list, manual access and a single request per prompt are also set by the lab.
4. Set `LOCAL_MODEL_LABEL` to the actual model name. The reference model was Qwen2.5-Coder-1.5B-Instruct-4bit served locally through MLX. No model is downloaded automatically. The label is descriptive. The model request uses the model ID.

```sh
export TZ=UTC OMEGA_TELEMETRY_DISABLED=1 TIRION_OFFLINE=1 DO_NOT_TRACK=1
export NEXT_TUESDAY_TIRION="$(command -v tirion)"
export LOCAL_MODEL_LABEL='your actual model name'
test -x "$NEXT_TUESDAY_TIRION"
node src/cli.mjs run --name trial --limit 3 --model-label "$LOCAL_MODEL_LABEL"
node src/cli.mjs inspect --name trial
```

Without a configured Tirion executable, the lab can inspect drift and leave affected cases on HOLD. The fixed export checks and archived reproduction need neither model. Avoid two concurrent campaigns against one small model service.

A new private directory under `.state/` holds the journal, Omega checkpoints, tool effects and completed work. Use a fresh name when changing any inputs. The run command accepts `--model` and `--endpoint` for a different loopback server. Keep all provider settings fixed on restart.

## Interrupt a disposable run

```sh
npm run cut-power
```

The separate POSIX harness uses `127.0.0.1:18746/v1` and `default_model`. It starts its own workers, suspends a child at a specific durable boundary and kills that child from the parent. It verifies recovery with the same campaign code. The final JSON object contains a generated name beginning with `cut-`. Use that name as `CUT_NAME` below. See [what to check](recovery.md).

## Run longer and freeze an archive

```sh
node src/cli.mjs run --name overnight --work-seconds 21840 --model-label "$LOCAL_MODEL_LABEL"
node src/cli.mjs inspect --name overnight
npm run freeze -- --run .state/overnight --cut ".state/$CUT_NAME" --out runs/my-shift
npm run verify -- runs/my-shift
npm run rebuild -- --from runs/my-shift --index 0
npm run boundaries -- --from runs/my-shift --out questions.json
npm run report -- --from runs/my-shift --to summary.html --lang en
```

Use a real `CUT_NAME` and a matching implementation. Omit `--cut` and its argument for a standalone run. Choose new output names. An in-progress export is an immutable prefix. The verifier reports `continuous` only when the run reached its target, has one start, and earned at least 21,600,000 ms. Timing is based on finished jobs. Stopping and resuming a campaign can recover its work, but the resumed campaign cannot qualify as a single continuous run.

The optional `--revision` is a 40-character lowercase Git SHA. Use the actual checked-out revision. A plain local run defaults to `local`. The recipe separately fingerprints the engine, fixture, instructions and lockfile. The storage code rejects incompatible resumes. Its digest does not cover the external model service, operating system or all environment variables.

## Read an existing public quality gate

Only run this section against a public project you intend to check. The gate reader makes explicit read-only HTTPS requests to SonarQube Cloud. It takes no credentials. Project import, source analysis and quality-gate configuration are external steps. There is no account creation, scan, gate modification or repository write in the reader.

```sh
REVISION="$(git rev-parse HEAD)"
mkdir -p .local
npm run gate -- --project "$PROJECT" --revision "$REVISION" --region eu --out .local/main.json
node src/cli.mjs run --name checked --limit 3 --project "$PROJECT" --revision "$REVISION" \
  --gate .local/main.json --model-label "$LOCAL_MODEL_LABEL"
```

Set `PROJECT` to the public project key. Choose `us` for a US instance. The reader requires one designated main branch named `main`. It checks the latest analysis before and after the metric read. Errors abort the capture. A completed capture that does not pass exits with code 2 and remains available for review. Use a fresh capture after any new analysis.

| Result | Workflow response |
| --- | --- |
| MISSING | Local investigation only. No external pass is claimed. |
| STALE | Request matching analysis. Suppress repair and hold the batch. |
| HOLD | Send the reviewer the count of failing conditions. Keep the metrics available. Suppress repair. |
| PASS | Allow a reviewed candidate replay subject to the calendar checks. A maintainer still decides. |

A capture is a point-in-time observation. A local file can be altered. Recheck the public analysis and commit directly before relying on it. Nothing in this workflow merges a change. Test fixtures have no standing as evidence.
