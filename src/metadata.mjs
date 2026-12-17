import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint } from './store.mjs';
import { gateStatus, publicSnapshot, gatePolicy, identifier } from './gate.mjs';

function byAscii(left, right) {
  if (left < right) return -1;
  return left > right ? 1 : 0;
}

const base = fileURLToPath(new URL('../', import.meta.url));
export function recipe() {
  const files = ['package-lock.json', 'docs/agent.md', 'docs/repair.txt'];
  for (const dir of ['src', 'fixtures']) {
    files.push(
      ...readdirSync(join(base, dir))
        .filter((name) => name.endsWith('.mjs'))
        .map((name) => dir + '/' + name)
    );
  }
  return fingerprint(
    files.sort(byAscii).map((path) => [path, fingerprint(readFileSync(join(base, path), 'utf8'))])
  );
}
export function manifest(options, items) {
  const { name, model, target, maximum, modelLabel, revision, gateData } = options;
  const project = options.project ?? null;
  if (gateData && (!project || !identifier.test(project)))
    throw new Error('Specify a project with gate data');
  const capture = publicSnapshot(gateData);
  if (capture && Date.parse(capture.capturedAt) > Date.now())
    throw new RangeError('Gate capture is in the future');
  const gate = gateStatus(capture, revision, project);
  if (gateData && (!revision || revision === 'local'))
    throw new Error('Specify a revision with gate data');
  return {
    schema: 2,
    name,
    model,
    modelLabel,
    target,
    maximum,
    recipe: recipe(),
    revision,
    gate,
    project,
    capture,
    gatePolicy: gatePolicy(gate, capture),
    evidence: capture ? fingerprint(capture) : null,
    size: items.length,
    queue: fingerprint(items),
    versions: {
      node: process.versions.node,
      tz: process.versions.tz,
      icu: process.versions.icu,
      omega: JSON.parse(readFileSync(join(base, 'package.json'), 'utf8')).dependencies[
        '@future-agi/omega-core'
      ],
    },
  };
}
