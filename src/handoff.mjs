import { choose, brief } from './choice.mjs';

export const prompts = {
  scout:
    'Read the timezone evidence. If the UTC offset changes choose SHIFT. Otherwise choose FLAT. Exactly one word.',
  triage:
    'You categorize results. If there are no errors, state PASS. Otherwise state FAIL. Answer exactly one word.',
  reviewer:
    'Read the evidence. If independent checks disagree choose HOLD. Otherwise choose FIX if drift is present or PASS if there are zero failures. Exactly one word.',
  editor:
    'Classify the following test report subject with one of these words: DEFECT or HEALTHY. Output a single word.',
};

export function decision(text, options, fallback) {
  return { ...choose(text, options, fallback), text: brief(text) };
}

export function reportLine(stats) {
  return 'Input: ' + JSON.stringify({ errors: stats.failed, caseCount: stats.total });
}

export function reviewLine(disagreements, failed, groups) {
  const shifts = groups.map((g) => g.minutes).join(', ') || 'none';
  return `Independent disagreements: ${disagreements}. Failing samples: ${failed}. Drift minutes: ${shifts}. Choose HOLD if disagreements, FIX if failing samples and no disagreements, else PASS.`;
}

export function editorialLine(scan) {
  const witness = scan.stats.groups[0]?.example;
  if (witness)
    return `Weekly meeting scheduled for ${witness.expected.local} was observed at ${witness.actual.local}, a difference of ${witness.drift} minutes. Timers checked separately.`;
  return `All ${scan.stats.passed} samples passed. No defect reproduced.`;
}
