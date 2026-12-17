import { choose, brief } from './choice.mjs';

export const prompts = {
  scout: 'Pick an extra calendar probe. Reply with one word. SHIFT when observed offsets vary, FLAT when they are identical.',
  triage: 'Choose which regression to minimize first. Reply with TIMER when any timer is broken, else CLOCK when wall appointments drift, else CLEAR. One word only.',
  reviewer: 'Read the evidence. If independent checks disagree choose HOLD. Otherwise choose FIX if drift is present or PASS if there are zero failures. Exactly one word.',
  editor: 'Pick the lead for the morning report. Reply with one word: BLOCK for failed controls, PATCH for a verified regression still needing review, QUIET for clean checks.'
};

export function decision(text, options, fallback) {
  return { ...choose(text, options, fallback), text: brief(text) };
}

export function reportLine(zone, year, stats) {
  return [
    zone, year, `Wall failures: ${stats.failed - stats.badTimers}.`,
    `Timer failures: ${stats.badTimers}.`,
    'Choose TIMER if timer failures > 0, CLOCK for wall failures > 0, otherwise CLEAR.'
  ].join(' ');
}

export function reviewLine(disagreements, failed, groups) {
  const shifts = groups.map(g => g.minutes).join(', ') || 'none';
  return `Independent disagreements: ${disagreements}. Failing samples: ${failed}. Drift minutes: ${shifts}. Choose HOLD if disagreements, FIX if failing samples and no disagreements, else PASS.`;
}

export function editorialLine(summary) {
  if (summary.hold) return 'Independent controls or patch validation failed. Select BLOCK.';
  if (summary.failed) return 'Wall-clock regression verified. A change needs human review. Select PATCH.';
  return 'All recurrence probes passed, no failures. Select QUIET.';
}
