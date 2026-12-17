export function underTest(start, weeks, intent) {
  if (intent === 'wall') {
    return start.add({ days: 7 * weeks });
  } else {
    return start.add({ hours: 168 * weeks });
  }
}
