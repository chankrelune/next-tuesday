export function underTest(start, weeks, intent) {
  if (intent !== 'wall' && intent !== 'elapsed') throw new TypeError('Unsupported intent');
  if (intent === 'wall') return start.add({ days: 7 * weeks });
  return start.add({ hours: 168 * weeks });
}
