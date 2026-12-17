export function orderedYears() {
  const years = [2026, 2025, 2027, 2011, 2007, 2024, 2028, 2019, 2020, 2038];
  for (let year = 2037; year >= 1970; year--) years.push(year);
  return [...new Set(years)];
}
