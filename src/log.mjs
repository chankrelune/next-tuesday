import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export function append(file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  appendFileSync(file, JSON.stringify(value) + '\n', { encoding: 'utf8', mode: 0o600, flush: true });
}
