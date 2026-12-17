import { parseArgs } from 'node:util';
import { readJson } from './store.mjs';
import { confinePath } from './safe-path.mjs';

function whole(value, name, lower, upper) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < lower || number > upper) {
    throw new RangeError('Invalid ' + name);
  }
  return number;
}

function loadGateData(gatePath, project, revision) {
  const safeGate = gatePath ? confinePath(gatePath) : null;
  const gateData = safeGate ? readJson(safeGate) : null;
  if (gatePath && !gateData) throw new Error('Missing gate capture');
  if (gateData && (!project || revision === 'local'))
    throw new Error('--gate requires --project and --revision');
  if (!gateData && project) throw new Error('--project requires --gate');
  return gateData;
}

export function options(args) {
  const entries = [
    'name',
    'model',
    'endpoint',
    'revision',
    'project',
    'gate',
    'limit',
    'work-seconds',
    'model-label',
    'zone',
    'year',
    'input',
  ];
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: Object.fromEntries(entries.map((key) => [key, { type: 'string' }])),
  });
  if (positionals.length !== 1) throw new Error('Use run, inspect, replay or check');
  const name = values.name ?? 'demo';
  if (!/^[a-z0-9][a-z0-9_-]{0,59}$/i.test(name)) throw new TypeError('Invalid run name');
  const revision = values.revision ?? 'local';
  if (revision !== 'local' && !/^[0-9a-f]{40}$/.test(revision))
    throw new TypeError('Expected a commit SHA');
  const target = whole(values['work-seconds'] ?? 0, 'work-seconds', 0, 86400) * 1000;
  const maximum = whole(values.limit ?? (target ? 30000 : 3), 'limit', 1, 30000);
  const gateData = loadGateData(values.gate, values.project, revision);
  return {
    project: values.project,
    action: positionals[0],
    name,
    revision,
    target,
    maximum,
    model: values.model ?? 'default_model',
    modelLabel: values['model-label'] ?? 'user-supplied local model',
    endpoint: values.endpoint ?? 'http://127.0.0.1:18746/v1',
    gateData,
    tirion: process.env.NEXT_TUESDAY_TIRION,
    zone: values.zone ?? 'America/New_York',
    year: whole(values.year ?? 2026, 'year', 1970, 2038),
    input: values.input,
  };
}
