import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { request } from './request.mjs';
import { once } from './cache.mjs';
import { fingerprint } from './store.mjs';

const source = (url) => readFileSync(new URL(url, import.meta.url), 'utf8');
const template = source('../docs/repair.txt');
const candidate = source('./candidate.mjs');
const baseline = source('../fixtures/scheduler.mjs');
const allowedFixture = 'f4c8b258d389a3e282be1817a64482fc7038dd2e27d76dd6335744cba2cfa1f3';
const fixedLine = "  if (intent === 'wall') return start.add({ days: 7 * weeks });";
export const correction = baseline
  .replace('  return start.add', fixedLine + '\n  return start.add')
  .replace(/^\/\/ Deliberately seeded bug:.*\n/, '');
export const repairKey = fingerprint({ template, candidate, baseline });
const args = [
  '--instructions-file',
  'docs/agent.md',
  '--mode',
  'ask',
  '--shell-sandbox',
  'required',
  '--deny-tool',
  '*',
  '--access',
  'manual',
  '--prompt-permission-mode',
  'fail-on-ask',
  '--no-subagents',
  '--no-memory-auto-save',
  '--max-model-requests',
  '1',
  '--max-output-tokens',
  '330',
  '--format',
  'jsonl',
  '--prompt',
  '-',
];

// A model's response is data. Only a match to the reviewed function selects that
// implementation. Neither the transcript nor any unreviewed text runs as code.
function normalize(text) {
  return text.trim().replace(/\r/g, '').replaceAll('"', "'").replace(/\s+/g, '');
}
export function recognized(text) {
  let body = text.trim();
  if (body.startsWith('```')) {
    const lines = body.split('\n');
    if (!['```', '```js', '```javascript'].includes(lines[0].trim()) || lines.at(-1).trim() !== '```')
      return false;
    body = lines.slice(1, -1).join('\n');
  }
  const safeImport = "import { Temporal } from '@js-temporal/polyfill';";
  if (body.startsWith(safeImport)) body = body.slice(safeImport.length);
  return normalize(body) === normalize(candidate);
}

export async function propose(folder, evidence, executable, onEvent) {
  if (fingerprint(baseline) !== allowedFixture)
    return { accepted: false, reason: 'Custom scheduler: request manual review', key: repairKey };
  if (!executable) return { accepted: false, reason: 'No offline Tirion configured', key: repairKey };
  const file = join(folder, 'repair-' + repairKey + '.json');
  return once(file, { repairKey }, () => {
    const history = [];
    const witness = evidence.witness;
    const incident = `From ${witness.origin.local} in ${witness.sample.zone}, expected ${witness.expected.local}, received ${witness.actual.local}. Timers must keep their duration.`;
    const prompts = [template.replace('Node.js ESM.', incident + '\nNode.js ESM.'), template];
    for (const prompt of prompts) {
      const started = new Date().toISOString();
      onEvent?.('tirion-start', { repairKey, requestAttempt: history.length + 1 });
      const { text, input, output } = request(executable, args, prompt);
      const accepted = recognized(text);
      const attempt = {
        started,
        ended: new Date().toISOString(),
        prompt,
        input,
        output,
        accepted,
        answerHash: fingerprint(text),
        ...(accepted ? { code: candidate } : {}),
      };
      history.push(attempt);
      onEvent?.('tirion-answer', { accepted, input, output });
      if (accepted) break;
    }
    return {
      key: repairKey,
      accepted: history.at(-1).accepted,
      history,
      source: fingerprint(baseline),
      proposed: fingerprint(correction),
    };
  });
}
