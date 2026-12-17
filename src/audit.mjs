import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export function audit(zone, rows) {
  const result = spawnSync(
    process.execPath,
    [fileURLToPath(new URL('./cross-worker.mjs', import.meta.url))],
    {
      env: { TZ: zone, LANG: 'C' },
      input: JSON.stringify(rows),
      encoding: 'utf8',
      timeout: 15000,
      maxBuffer: 4194304,
    }
  );

  if (result.status !== 0) {
    throw new Error('Independent date check failed');
  }

  return JSON.parse(result.stdout);
}
