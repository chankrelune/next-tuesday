export function elapsedCredit(before, after, wallMilliseconds) {
  const duration = after - before;
  const measured = Math.floor(duration);
  const credit = Math.min(measured, wallMilliseconds);

  if (credit < 0 || credit > 300000 || !Number.isFinite(credit)) {
    return 0;
  }

  return credit;
}
