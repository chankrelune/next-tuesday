// A capture is evidence about a particular public project, not a credential.
export const services = Object.freeze({
  eu: 'https://sonarcloud.io',
  us: 'https://sonarqube.us',
});
export const identifier = /^[A-Za-z0-9_.:-]{1,300}$/;
export const commit = /^[a-f0-9]{40}$/;

const validId = (v) => typeof v === 'string' && identifier.test(v);
const timestamp = (s) =>
  typeof s === 'string' &&
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})$/.test(s) &&
  Number.isFinite(Date.parse(s));
const metricOk = (c) => validId(c?.metricKey) && c.status === 'OK';
const validMetadata = (s) =>
  Object.values(services).includes(s.source) &&
  validId(s.id) &&
  validId(s.project) &&
  typeof s.revision === 'string' &&
  commit.test(s.revision) &&
  Number.isSafeInteger(s.lines) &&
  s.lines > 0 &&
  timestamp(s.analysedAt) &&
  timestamp(s.capturedAt) &&
  Date.parse(s.analysedAt) <= Date.parse(s.capturedAt);

function passingConditions(result) {
  if (result?.status !== 'OK' || result.ignoredConditions !== false) return false;
  const entries = result.conditions;
  if (!Array.isArray(entries) || entries.length === 0 || !entries.every(metricOk)) return false;
  return new Set(entries.map((c) => c.metricKey)).size === entries.length;
}

export function gateStatus(snapshot, revision, project) {
  if (!snapshot) return 'MISSING';
  if (snapshot.revision !== revision || snapshot.branch !== 'main' || snapshot.project !== project)
    return 'STALE';
  if (!validMetadata(snapshot) || !passingConditions(snapshot.projectStatus)) return 'HOLD';
  return 'PASS';
}

// Store only the projected fields from the read-only API response. This protects
// a shared evidence pack if someone hands the lab a log with unrelated metadata.
export function publicSnapshot(snapshot) {
  if (!snapshot) return null;
  const { source, project, branch, revision, id, analysedAt, capturedAt, lines, projectStatus } =
    snapshot;
  if (!validMetadata(snapshot) || !validId(branch)) throw new TypeError('Invalid capture metadata');
  const { status, conditions, ignoredConditions } = projectStatus ?? {};
  if (!Array.isArray(conditions) || typeof ignoredConditions !== 'boolean' || !validId(status)) {
    throw new TypeError('Incomplete gate result');
  }
  const clean = conditions.map((c) => {
    if (!validId(c?.metricKey) || !validId(c.status)) throw new TypeError('Malformed gate condition');
    return { metricKey: c.metricKey, status: c.status };
  });
  return {
    source,
    project,
    branch,
    revision,
    id,
    analysedAt,
    capturedAt,
    lines,
    projectStatus: { status, conditions: clean, ignoredConditions },
  };
}

export function gatePolicy(gate, snapshot) {
  const blocked = !['PASS', 'MISSING'].includes(gate);
  const failed =
    snapshot?.projectStatus?.conditions?.filter((c) => c.status !== 'OK').map((c) => c.metricKey) ?? [];
  if (gate === 'MISSING') return { blocked, failed, action: 'LOCAL_ONLY' };
  if (gate === 'PASS') return { blocked, failed, action: 'REVIEW_ONLY' };
  if (gate === 'STALE') return { blocked, failed, action: 'REFRESH_ANALYSIS' };
  return { blocked, failed, action: failed.length ? 'REVIEW_METRICS' : 'CHECK_EVIDENCE' };
}
