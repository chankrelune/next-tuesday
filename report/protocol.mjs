import { strict as assert } from 'node:assert';

export const roles = ['scout', 'scan', 'triage', 'reduce', 'reviewer', 'repair', 'editor'];
const writes = new Map([
  [1, 'observations'],
  [3, 'witnesses'],
  [5, 'resolution'],
]);
const digest = /^[a-f0-9]{64}$/;
const workflowId = /^workflow_run_[a-f0-9-]{36}$/;

export function emptyPart() {
  return { steps: [], effects: new Map(), questions: 0, failures: 0, failed: false };
}

export function beginBatch(e, part) {
  assert(e.attempt !== part.beganBy || part.retry, 'Unannounced restart');
  assert.equal(e.resumed, Boolean(part.id), 'Resume flag disagrees with the last checkpoint');
  if (part.task) assert.deepEqual(e.task, part.task, 'Batch changed after restart');
  assert(!part.staged, 'Repeated a staged job');
  part.task = e.task;
  part.beganBy = e.attempt;
  part.retry = false;
  // Omega assigns a new workflow ID on resume. Completed node IDs survive.
  part.span = null;
  part.pending = null;
}

function checkStep(e, part) {
  const position = part.steps.length;
  assert.equal(e.step, position + part.failures, 'Skipped or repeated Omega step');
  assert(position < roles.length, 'Unexpected extra step');
  assert.equal(roles[position], e.last);
  assert.deepEqual(e.next, roles.slice(position + 1, position + 2));
  const write = writes.get(position);
  if (write) assert(part.effects.has(write), 'Missing durable tool effect');
  part.steps.push(e.last);
}

function checkFailure(e, part) {
  assert(!part.failed, 'Repeated failure without retry');
  assert.equal(e.step, part.steps.length + part.failures, 'Unexpected failure step');
  assert.equal(e.last, part.steps.at(-1), 'Failure checkpoint disagrees with last step');
  assert.deepEqual(e.next, [], 'Failure checkpoint should have no pending next step');
  part.failures++;
  part.failed = true;
}

export function checkpoint(e, part) {
  assert(workflowId.test(e.id), 'Malformed workflow ID');
  if (part.span) assert.equal(e.id, part.span, 'Changed workflow ID inside a single attempt');
  assert.notEqual(part.phase, 'finished', 'Unexpected checkpoint after completion');
  part.span = e.id;
  part.phase = e.phase;
  part.id = e.id;
  if (e.phase === 'after_superstep') {
    checkStep(e, part);
    return;
  }
  if (e.phase === 'failed') {
    checkFailure(e, part);
    return;
  }
  assert.equal(e.phase, 'finished', 'Unknown checkpoint phase');
  assert.deepEqual(part.steps, roles);
  assert.equal(e.step, roles.length - 1 + part.failures);
  assert.equal(e.last, roles.at(-1));
  assert.deepEqual(e.next, []);
}

function effect(e, part) {
  const stage = writes.get(part.steps.length);
  assert(stage && stage === e.stage, 'Tool effect outside its step');
  assert(!part.pending, 'Unanswered repair request');
  assert(digest.test(e.digest), 'Invalid tool digest');
  const old = part.effects.get(stage);
  if (old) {
    assert.equal(e.digest, old.digest, 'Stored effect changed on resume');
    assert(e.attempt !== old.attempt || part.span !== old.span, 'Repeated effect in one step');
  }
  part.effects.set(stage, { digest: e.digest, attempt: e.attempt, span: part.span });
}

function startProposal(e, part) {
  assert(!part.pending && part.steps.length === 5 && !part.accepted, 'Unexpected Tirion request');
  assert(digest.test(e.repairKey), 'Invalid proposal key');
  if (part.key) assert.equal(part.key, e.repairKey);
  part.key = e.repairKey;
  assert.equal(e.requestAttempt, part.questions + 1, 'Repair history out of order');
  assert(e.requestAttempt <= 2, 'Too many Tirion requests');
  part.pending = e;
}

function finishProposal(e, part) {
  assert(part.pending, 'Missing Tirion request');
  assert(typeof e.accepted === 'boolean', 'Missing Tirion result');
  for (const k of ['input', 'output'])
    assert(Number.isSafeInteger(e[k]) && e[k] >= 0, 'Invalid token count');
  part.accepted = e.accepted;
  part.pending = null;
  part.questions++;
}

const work = new Map([
  ['checkpoint', checkpoint],
  ['effect', effect],
  ['tirion-start', startProposal],
  ['tirion-answer', finishProposal],
]);

export function observeWork(e, part) {
  assert(
    part.beganBy === e.attempt && !part.retry && !part.staged,
    'Unexpected work outside an active batch'
  );
  if (e.event === 'retry') {
    assert([1, 2].includes(e.retry), 'Unknown retry');
    part.failed = false;
    part.retry = true;
    return;
  }
  assert(!part.failed, 'Expected retry after failed checkpoint');
  const observe = work.get(e.event);
  assert(observe, 'Unknown journal event');
  observe(e, part);
}
