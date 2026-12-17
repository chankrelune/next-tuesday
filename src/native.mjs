export function nativeExpected(sample) {
  const { local, weeks, intent } = sample;
  const start = new Date(local);
  const end = new Date(start);

  if (intent === 'wall') {
    end.setDate(end.getDate() + 7 * weeks);
  } else {
    end.setTime(start.getTime() + 604800000 * weeks);
  }

  return end.toISOString();
}

export function crossCheck(rows) {
  const tested = rows.length;
  const disagreements = [];

  rows.forEach((row) => {
    const nativeExpectedValue = nativeExpected(row.sample);
    const expectedValue = row.expected.utc;

    if (Date.parse(nativeExpectedValue) !== Date.parse(expectedValue)) {
      disagreements.push(row.sample);
    }
  });

  return { tested, disagreements };
}
