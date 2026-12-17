import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fingerprint } from './store.mjs';
import { gateStatus } from './gate.mjs';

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
    files.sort().map((path) => [path, fingerprint(readFileSync(join(base, path), 'utf8'))])
  );
}
export function manifest(options, items) {
  const { name, model, target, maximum, modelLabel, revision, gateData } = options;
  const gate = gateStatus(gateData, revision);
  if (gateData && (!revision || revision === 'local'))
    throw new Error('Specify a revision with gate data');
  return {
    schema: 1,
    name,
    model,
    modelLabel,
    target,
    maximum,
    recipe: recipe(),
    revision,
    gate,
    evidence: gateData ? fingerprint(gateData) : null,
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
