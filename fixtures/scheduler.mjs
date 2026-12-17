// Deliberately seeded bug: treating a floating weekly meeting like an interval timer.
export function underTest(start, weeks, intent) {
  if (intent !== 'wall' && intent !== 'elapsed') throw new TypeError('Unsupported intent');
  return start.add({ hours: 168 * weeks });
}
