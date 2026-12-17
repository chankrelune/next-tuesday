import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { request } from './request.mjs';
import { matchProposal } from './proposal.mjs';
import { once } from './cache.mjs';
import { fingerprint } from './store.mjs';

const source = (url) => readFileSync(new URL(url, import.meta.url), 'utf8');
const template = source('../docs/repair.txt');
const candidate = source('./candidate.mjs');
const baseline = source('../fixtures/scheduler.mjs');
const allowedFixture = 'f4c8b258d389a3e282be1817a64482fc7038dd2e27d76dd6335744cba2cfa1f3';
export const correction = candidate;
const contract = [
  'Fix a seeded calendar bug in this Node.js ESM module. Preserve the intent guard and timer branch.',
  'For a wall appointment, insert one early return just before the final return.',
  'Use an if statement without braces, start.add, and an integer number of calendar days.',
  'Return the entire corrected exported function. Do not repeat the comment or add imports.',
  baseline,
].join('\n');
export const repairKey = fingerprint({ template, contract, candidate, baseline });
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

export function recognized(text) {
  return matchProposal(text, candidate) !== null;
}

export async function propose(folder, evidence, executable, onEvent, ask = request) {
  if (fingerprint(baseline) !== allowedFixture)
    return { accepted: false, reason: 'Custom scheduler: request manual review', key: repairKey };
  if (!executable) return { accepted: false, reason: 'No offline Tirion configured', key: repairKey };
  const file = join(folder, 'repair-' + repairKey + '.json');
  return once(file, { repairKey }, () => {
    const history = [];
    const witness = evidence.witness;
    const incident = `From ${witness.origin.local} in ${witness.sample.zone}, expected ${witness.expected.local}, received ${witness.actual.local}. Timers must keep their duration.`;
    const prompts = [incident + '\n' + contract, template];
    for (const prompt of prompts) {
      const started = new Date().toISOString();
      onEvent?.('tirion-start', { repairKey, requestAttempt: history.length + 1 });
      const { text, input, output } = ask(executable, args, prompt);
      const selection = matchProposal(text, candidate);
      const accepted = selection !== null;
      const attempt = {
        started,
        ended: new Date().toISOString(),
        prompt,
        input,
        output,
        accepted,
        selection,
        answerHash: fingerprint(text),
        ...(accepted ? { code: candidate, answer: text } : {}),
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
