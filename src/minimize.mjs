import { reduce, compare } from './matrix.mjs';

export function minimize(stats, focus, schedule) {
  const findings = [];
  stats.groups.forEach(group => {
    const witness = reduce(group.example.sample, schedule);
    if (witness === null) {
      return;
    }
    const clock = compare({ ...witness.sample, intent: 'wall' }, schedule);
    const timer = compare({ ...witness.sample, intent: 'elapsed' }, schedule);
    findings.push({
      minutes: group.minutes,
      count: group.count,
      witness: witness.drift === group.minutes ? witness : group.example,
      timerPassed: timer.drift === 0,
      clockFailed: clock.drift !== 0
    });
  });
  if (focus === 'TIMER') {
    findings.sort((a, b) => a.timerPassed - b.timerPassed);
  }
  return findings;
}
