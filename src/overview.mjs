export function overview(rows) {
  const total = rows.reduce((acc, row) => acc + row.stats.total, 0);
  const passed = rows.reduce((acc, row) => acc + row.stats.passed, 0);
  const failed = rows.reduce((acc, row) => acc + row.stats.failed, 0);
  const badTimers = rows.reduce((acc, row) => acc + row.stats.badTimers, 0);
  const held = rows.filter((row) => row.status === 'HOLD').length;
  const jobsMs = rows.reduce((acc, row) => acc + row.jobsMs, 0);

  return {
    zones: new Set(rows.map((row) => row.zone)).size,
    years: new Set(rows.map((row) => row.year)).size,
    batches: rows.length,
    total,
    passed,
    failed,
    badTimers,
    held,
    jobsMs,
  };
}
