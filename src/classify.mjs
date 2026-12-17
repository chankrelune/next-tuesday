export function classify(stats, checks, skipped, patch) {
  if (
    stats.badTimers > 0 ||
    skipped > 0 ||
    checks.unpaired > 0 ||
    checks.disagreements > 0 ||
    checks.missing > 0
  ) {
    return 'HOLD';
  }
  if (stats.failed === 0) {
    return 'CLEAN';
  }
  if (patch?.verified === true) {
    return 'REVIEW';
  }
  return 'HOLD';
}
