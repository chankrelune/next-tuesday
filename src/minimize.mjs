import { reduce, compare } from './matrix.mjs';

export function minimize(stats, focus, schedule) {
  const findings = [];
  stats.groups.forEach((group) => {
    const first = reduce(group.example.sample, schedule);
    if (first === null) {
      return;
    }
    const witness = first.drift === group.minutes ? first : group.example;
    const clock = compare({ ...witness.sample, intent: 'wall' }, schedule);
    const timer = compare({ ...witness.sample, intent: 'elapsed' }, schedule);
    findings.push({
      minutes: group.minutes,
      count: group.count,
      witness,
      timerPassed: timer.drift === 0,
      clockFailed: clock.drift !== 0,
    });
  });
  if (focus === 'TIMER') {
    findings.sort((a, b) => Number(a.timerPassed) - Number(b.timerPassed));
  }
  return findings;
}
