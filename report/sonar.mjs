// One explicit public-project read. No tokens, private project access or write endpoints.
import { strict as assert } from 'node:assert';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';
import { gateStatus, services, identifier, commit } from '../src/gate.mjs';
import { confinePath } from '../src/safe-path.mjs';

const routes = {
  branches: 'project_branches/list',
  analyses: 'project_analyses/search',
  measures: 'measures/component',
};
export function publicReader(region = 'eu') {
  assert(Object.hasOwn(services, region), 'Use eu or us');
  return async (service, params) => {
    assert(Object.hasOwn(routes, service), 'Unexpected service');
    const url = new URL('/api/' + routes[service], services[region]);
    url.search = new URLSearchParams(params);
    const reply = await fetch(url, {
      method: 'GET',
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
      headers: { Accept: 'application/json' },
    });
    if (!reply.ok) throw new Error('SonarQube ' + service + ' returned ' + reply.status);
    return reply.json();
  };
}

function head(payload, revision) {
  const row = payload.analyses?.[0];
  assert(row?.key && identifier.test(row.key), 'Analysis not found');
  assert(row.revision === revision, 'The latest analysis does not match the requested revision');
  assert(Number.isFinite(Date.parse(row.date)), 'Missing analysis date');
  return { id: row.key, analysedAt: row.date };
}

function conditionOf(c) {
  const metricKey = c.metricKey ?? c.metric;
  const status = c.status ?? c.level;
  assert(typeof metricKey === 'string' && identifier.test(metricKey), 'Missing gate metric');
  assert(['OK', 'WARN', 'ERROR', 'NO_VALUE', 'NONE'].includes(status), 'Unknown metric result');
  return { metricKey, status };
}
export function measures(payload, project) {
  const c = payload.component;
  assert(c?.key === project, 'Unexpected SonarQube project');
  const values = new Map(c.measures.map((m) => [m.metric, m.value]));
  const lines = Number(values.get('ncloc'));
  assert(Number.isSafeInteger(lines) && lines > 0, 'Empty or unanalyzed project');
  const status = values.get('alert_status');
  const raw = values.get('quality_gate_details');
  assert(typeof raw === 'string', 'Gate details unavailable');
  const details = JSON.parse(raw);
  assert(status && (details.level ?? details.status) === status, 'Inconsistent gate result');
  assert(Array.isArray(details.conditions) && details.conditions.length, 'No gate conditions returned');
  const conditions = details.conditions.map(conditionOf);
  const ignoredConditions = Boolean(details.ignoredConditions);
  return { lines, projectStatus: { status, conditions, ignoredConditions } };
}

// Both reads must return the same latest main analysis. A failed or changed project
// never becomes credible merely because a response contains the string "OK".
export async function capture({ project, revision, region = 'eu' }, read = publicReader(region)) {
  assert(identifier.test(project) && typeof project === 'string', 'Expected a public project key');
  assert(commit.test(revision), 'Expected the 40-character commit hash from main');
  const { branches } = await read('branches', { project });
  const mains = branches.filter((b) => b.isMain === true);
  assert(mains.length === 1 && mains[0].name === 'main', 'Target is not the main branch');
  const branch = 'main';
  const latest = async () => head(await read('analyses', { project, branch, ps: '1' }), revision);
  const initial = await latest();
  const status = measures(
    await read('measures', {
      component: project,
      branch,
      metricKeys: 'alert_status,quality_gate_details,ncloc',
    }),
    project
  );
  assert.deepEqual(await latest(), initial, 'Analysis changed during capture');
  return {
    source: services[region],
    project,
    branch,
    revision,
    ...initial,
    ...status,
    capturedAt: new Date().toISOString(),
  };
}

export const assessed = gateStatus;

export async function runCli(argv, runCapture = capture) {
  const { values } = parseArgs({
    args: argv,
    options: {
      project: { type: 'string' },
      revision: { type: 'string' },
      region: { type: 'string' },
      out: { type: 'string' },
    },
  });
  if (!values.out || !values.project || !values.revision)
    throw new Error('Use --project KEY --revision COMMIT --out NEW.json [--region eu|us]');
  const outFile = confinePath(values.out);
  const snapshot = await runCapture(values);
  writeFileSync(outFile, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  const result = assessed(snapshot, values.revision, values.project);
  const analysisId = String(snapshot.id).replaceAll(/[^A-Za-z0-9_.:-]/g, '');
  process.stdout.write(JSON.stringify({ analysis: analysisId, result }) + '\n');
  if (result !== 'PASS') process.exitCode = 2;
  return result;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await runCli(process.argv.slice(2));
}
