// Freeze one immutable prefix; never write into the running lab.
import {
  createReadStream,
  createWriteStream,
  mkdirSync,
  existsSync,
  writeFileSync,
  renameSync,
  mkdtempSync,
  rmSync,
} from 'node:fs';
import { join, relative, dirname, isAbsolute } from 'node:path';
import { createInterface } from 'node:readline';
import { createGzip } from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
import { readJson, fingerprint } from '../src/store.mjs';
import { evidenceFile } from '../src/ledger.mjs';
import { confinePath } from '../src/safe-path.mjs';
import { readPack } from './validate.mjs';

function* committed(src, count) {
  for (let index = 0; index < count; index++) {
    const row = readJson(evidenceFile(join(src, 'rows'), index));
    if (!row) throw new Error('Missing committed row ' + index);
    yield JSON.stringify(row) + '\n';
  }
}

async function* journal(src, progress, keys) {
  const raw = createReadStream(join(src, 'events.ndjson'));
  const events = createInterface({
    input: raw,
    crlfDelay: Infinity,
  });
  try {
    for await (const line of events) {
      if (!line.trim()) continue;
      const entry = JSON.parse(line);
      if (entry.event === 'tirion-start') keys.add(entry.repairKey);
      yield line + '\n';
      if (
        progress.reason &&
        entry.event === 'stop' &&
        entry.parent === progress.parent &&
        entry.reason === progress.reason &&
        entry.asOf === progress.asOf
      )
        return;
      if (!progress.reason && entry.event === 'recorded' && entry.digest === progress.parent) return;
    }
    throw new Error('Journal prefix is not yet complete');
  } finally {
    events.close();
    raw.destroy();
  }
}

const zip = (iterator, target) =>
  pipeline(iterator, createGzip({ level: 6 }), createWriteStream(target, { flags: 'wx' }));
const write = (to, data) => writeFileSync(to, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
const nested = (parent, child) => {
  const rel = relative(parent, child);
  return !rel || (!rel.startsWith('..') && !isAbsolute(rel));
};

async function freeze(src, dest, cut) {
  const progress = readJson(join(src, 'progress.json'));
  const manifest = readJson(join(src, 'manifest.json'));
  if (!manifest || !progress?.count) throw new Error('No completed work found');
  mkdirSync(dest, { recursive: true });
  write(join(dest, 'run.json'), { manifest, progress });
  if (cut) write(join(dest, 'recovery.json'), readJson(join(src, 'recovery.json')));
  await zip(committed(src, progress.count), join(dest, 'rows.ndjson.gz'));
  const keys = new Set();
  await zip(journal(src, progress, keys), join(dest, 'events.ndjson.gz'));
  if (keys.size > 1) throw new Error('Unexpected repair keys');
  for (const key of keys) {
    if (!/^[0-9a-f]{64}$/.test(key)) throw new Error('Unexpected key');
    const entry = readJson(join(src, 'proposals', 'repair-' + key + '.json'));
    if (!entry || entry.digest !== fingerprint(entry.value)) throw new Error('Corrupted Tirion proposal');
    write(join(dest, 'proposal.json'), entry);
  }
}

export async function snapshot(src, dest, cut) {
  if (existsSync(dest) || nested(src, dest) || (cut && nested(cut, dest)))
    throw new Error('Choose a fresh output directory outside the runs');
  mkdirSync(dirname(dest), { recursive: true });
  const tmp = mkdtempSync(join(dirname(dest), 'prefix-'));
  try {
    await freeze(src, tmp, false);
    if (cut) await freeze(cut, join(tmp, 'cut'), true);
    const { summary } = await readPack(tmp);
    renameSync(tmp, dest);
    return summary;
  } finally {
    if (existsSync(tmp)) rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: { run: { type: 'string' }, out: { type: 'string' }, cut: { type: 'string' } },
  });
  if (!values.run || !values.out)
    throw new Error('Use --run .state/NAME --out runs/DIR [--cut .state/CUT]');
  const result = await snapshot(
    confinePath(values.run),
    confinePath(values.out),
    values.cut && confinePath(values.cut)
  );
  process.stdout.write(JSON.stringify({ batches: result.batches, cases: result.cases }) + '\n');
}
