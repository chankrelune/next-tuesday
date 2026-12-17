import { readFileSync } from 'node:fs';
import { crossCheck } from './native.mjs';

const rows = JSON.parse(readFileSync(0, 'utf8'));
if (!rows.every((row) => row.sample.zone === process.env.TZ)) {
  throw new Error('Every sample must belong to the requested time zone');
}
process.stdout.write(JSON.stringify(crossCheck(rows)));
