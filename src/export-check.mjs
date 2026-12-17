// One-way audit for an exported scheduler response. There is no credential,
// network transport, model access or executable schema in this input format.
import {
  localDate,
  namedZone,
  resolveLocal,
  scheduledInstant,
  LocalTimeConflict,
} from './local-time.mjs';
import { display, recurrence } from './clock.mjs';
import { measured } from './matrix.mjs';

const allowedChoices = ['earlier', 'later'];
function parsePolicy(policy = {}) {
  if (!policy || typeof policy !== 'object' || Array.isArray(policy))
    throw new TypeError('Invalid policy');
  for (const [phase, value] of Object.entries(policy)) {
    if (!['start', 'target'].includes(phase) || !allowedChoices.includes(value)) {
      throw new TypeError('Use earlier or later for the start or target policy');
    }
  }
  return policy;
}

function request(row) {
  const { local, zone, intent, weeks } = row.sample;
  const civil = localDate(local);
  namedZone(zone);
  recurrence(weeks, intent);
  const policy = parsePolicy(row.policy);
  if (intent === 'elapsed' && policy.target) throw new TypeError('A timer has no local target choice');
  const observed = scheduledInstant(row.scheduledUtc).toZonedDateTimeISO(zone);
  return { sample: { local, zone, intent, weeks }, civil, policy, observed };
}

function select(local, zone, phase, rules, decisions) {
  try {
    return resolveLocal(local, zone, phase);
  } catch (error) {
    if (!(error instanceof LocalTimeConflict)) throw error;
    const choice = rules[phase];
    if (!choice) throw error;
    decisions.push({ ...error.describe(), choice });
    return error[choice];
  }
}

export function inspectExport(row) {
  const { sample, civil, policy, observed } = request(row);
  const { zone, intent, weeks } = sample;
  const decisions = [];
  try {
    const origin = select(civil, zone, 'start', policy, decisions);
    // Wall events keep their requested civil time even after a shifted first occurrence.
    const expected =
      intent === 'wall'
        ? select(civil.add({ weeks }), zone, 'target', policy, decisions)
        : origin.add({ hours: 168 * weeks });
    return {
      ...measured(sample, origin, expected, observed),
      decisions,
      policyNeeded: false,
      driftNanoseconds: String(observed.epochNanoseconds - expected.epochNanoseconds),
    };
  } catch (error) {
    if (!(error instanceof LocalTimeConflict)) throw error;
    return {
      sample,
      actual: display(observed),
      ...error.describe(),
      policyNeeded: true,
      verdict: 'review',
      decisions,
    };
  }
}

export function inspectBatch(input) {
  if (!Array.isArray(input) || !input.length)
    throw new TypeError('Expected a nonempty array of schedules');
  const results = input.map((row, i) => {
    try {
      return inspectExport(row);
    } catch (error) {
      throw new Error('Invalid schedule at row ' + (i + 1) + ' (' + error.name + ')', { cause: error });
    }
  });
  const count = (verdict) => results.filter((r) => r.verdict === verdict).length;
  return { results, passed: count('pass'), failed: count('drift'), review: count('review') };
}
