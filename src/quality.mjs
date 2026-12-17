import { readJson } from './store.mjs';

export function inspectJob(row) {
  const { stats, checked, skipped, decisions, ids, patch } = row;
  const count = stats.groups.reduce((sum, g) => sum + g.count, 0);
  if (checked !== stats.total || stats.total !== stats.failed + stats.passed || count !== stats.failed) {
    throw new Error('Inconsistent counters');
  }
  if (Object.keys(ids).length !== 7 || Object.keys(decisions).length !== 4) {
    throw new Error('Incomplete handoff log');
  }
  if (skipped.some((s) => !['gap', 'fold'].includes(s.kind) || s.earlier === s.later)) {
    throw new Error('Missing ambiguity explanation');
  }
  if (row.status === 'REVIEW' && (!patch?.verified || patch.failures !== 0 || patch.cases !== checked)) {
    throw new Error('Incomplete patch replay');
  }
}

export function inspectSnapshot(folder) {
  const omega = readJson(folder + '/omega.json');
  if (omega?.checkpoint.phase !== 'finished') throw new Error('Incomplete final checkpoint');
  return { completed: omega.checkpoint.completedNodeIds, id: omega.context.workflowRunId };
}
