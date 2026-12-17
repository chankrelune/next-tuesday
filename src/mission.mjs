export function mission(years, zones) {
  for (const list of [years, zones]) {
    if (!Array.isArray(list) || list.length === 0 || new Set(list).size !== list.length) {
      throw new TypeError('Expected a non-empty list of distinct values');
    }
  }
  const queue = [];
  for (const [position, year] of years.entries()) {
    for (let i = 0; i < zones.length; i++) {
      queue.push({ year, zone: zones[(i + position * 17) % zones.length] });
    }
  }
  return queue;
}
