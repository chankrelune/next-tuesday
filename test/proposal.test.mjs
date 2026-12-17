// Test doubles stay local and never go into runs/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { recognized, correction, repairKey, propose } from '../src/repair.mjs';
import { request } from '../src/request.mjs';
import { underTest } from '../src/candidate.mjs';
import { startOf } from '../src/clock.mjs';
import { matchProposal } from '../src/proposal.mjs';
import { verifyProposal } from '../report/validate.mjs';
import { readJson, fingerprint } from '../src/store.mjs';

const sample = { local: '2026-03-03T09:00', zone: 'America/New_York', intent: 'wall', weeks: 1 };
const input = {
  witness: {
    sample,
    origin: { local: sample.local },
    expected: { local: '2026-03-10T09:00' },
    actual: { local: '2026-03-10T10:00' },
  },
};
const expression = 'start.add({ days: weeks * 7 });';
const codeFence = '```';
function temp(t) {
  const folder = mkdtempSync(join(tmpdir(), 'nt-proposal-test-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  return folder;
}
test('A token match cannot erase spaces in strings, join tokens or hide a newline after return', () => {
  const source = readFileSync(new URL('../src/candidate.mjs', import.meta.url), 'utf8');
  assert.equal(correction, source);
  assert.equal(matchProposal(source, source), 'module');
  assert.equal(matchProposal(source.replaceAll("'", '"'), source), 'module');
  assert.equal(matchProposal(expression, source), 'wall-expression');
  const wrapped = [codeFence + 'javascript', expression, codeFence].join('\r\n');
  assert.ok(recognized(wrapped));
  for (const bad of [
    source.replace('wall', 'w all'),
    source.replace('export function', 'exportfunction'),
    source.replace('return start', 'return\nstart'),
    source + 'alert(0)',
    expression + ';',
    expression.replace('7', '07'),
    expression.replace('days', 'hours'),
    expression + ' // extra',
    expression + '\0',
    null,
    'a'.repeat(4097),
    'return ' + expression,
    codeFence,
    codeFence + 'js\n' + expression,
    wrapped.replace('javascript', 'python'),
  ]) {
    assert.equal(recognized(bad), false);
  }
  assert.throws(() => underTest(startOf(sample), 1, 'unknown'), TypeError);
});

test('A repair is cached once, with separate response and executed-module identities', async (t) => {
  const folder = temp(t);
  const events = [],
    asks = [];
  const fake = (_cmd, args, prompt) => {
    assert(args.includes('--deny-tool'));
    assert(args.includes('--no-subagents'));
    asks.push(prompt);
    return { text: asks.length === 2 ? expression : 'invalid', input: 8, output: 4 };
  };
  const event = (name, data) => events.push({ name, ...data });
  const first = await propose(folder, input, 'never-executed', event, fake);
  assert.equal(first.accepted, true);
  assert.equal(first.history.length, 2);
  assert.equal(first.history[1].selection, 'wall-expression');
  assert.equal(first.proposed, fingerprint(correction));
  assert.equal(first.history[1].answerHash, fingerprint(expression));
  const copy = await propose(folder, input, 'never-executed', event, fake);
  assert.deepEqual(copy, first);
  assert.equal(asks.length, 2);
  assert.deepEqual(
    events.map((e) => e.name),
    ['tirion-start', 'tirion-answer', 'tirion-start', 'tirion-answer']
  );
  const saved = readJson(join(folder, 'repair-' + repairKey + '.json'));
  const stats = { tirion: events.filter((e) => e.name === 'tirion-answer') };
  const run = (x, module = first.proposed) =>
    verifyProposal(x, stats, new Set([repairKey]), new Set([module]), 2);
  assert.deepEqual(run(saved), first);
  assert.throws(() => run(saved, 'bad'), /Wrong module/);
  for (const mutation of [
    (a) => {
      a.answer += 'extra';
    },
    (a) => {
      a.selection = 'module';
    },
    (a) => {
      a.code += ' ';
    },
  ]) {
    const x = structuredClone(saved);
    mutation(x.value.history[1]);
    x.digest = fingerprint(x.value);
    assert.throws(() => run(x));
  }
});
test('An unconfigured or incompatible response leaves no reviewed candidate', async (t) => {
  const folder = temp(t);
  const missing = await propose(folder, input, null);
  assert.equal(missing.accepted, false);
  const refused = await propose(folder, input, 'test', null, () => ({
    text: 'No solution',
    input: 5,
    output: 1,
  }));
  assert.equal(refused.accepted, false);
  assert.equal(refused.history.length, 2);
  assert.equal(refused.history[0].answer, undefined);
  const immediate = await propose(temp(t), input, 'test', null, () => ({
    text: correction,
    input: 15,
    output: 43,
  }));
  assert.equal(immediate.history.length, 1);
  assert.equal(immediate.history[0].selection, 'module');
});

const line = (data) => JSON.stringify(data) + '\n';
const complete = line({ data: { outcome: { status: 'completed' } } });
const delta = (s) => line({ type: 'text_delta', data: s });
const usage = line({ type: 'session_usage', data: { cost: { input_tokens: 9, output_tokens: 4 } } });
const simulate = (stdout) =>
  request('/unused/tirion', [], 'prompt', (cmd, args, o) => {
    assert.equal(cmd, '/unused/tirion');
    assert.equal(o.env.TIRION_OFFLINE, '1');
    assert.equal(o.env.DO_NOT_TRACK, '1');
    assert.equal(o.env.SHELL, undefined);
    assert.equal(o.input, 'prompt');
    return { status: 0, stdout };
  });
test('Only a completed Tirion stream with content produces a proposal', () => {
  assert.deepEqual(simulate(delta('abc') + delta('def') + usage + complete), {
    text: 'abcdef',
    input: 9,
    output: 4,
  });
  assert.deepEqual(simulate(delta('abc') + complete), { text: 'abc', input: 0, output: 0 });
  assert.throws(() => simulate(complete), /No Tirion proposal/);
  assert.throws(() => simulate(delta('abc')), /did not finish/);
  assert.throws(() => simulate('invalid'), SyntaxError);
  assert.throws(() => request('relative/tirion', [], 'prompt', () => ({ status: 0 })), TypeError);
  assert.throws(() => request('', [], '', () => ({ status: 2 })), TypeError);
  assert.throws(() => request('/unused/tirion', [], '', () => ({ status: 2 })), /status 2/);
});
