export function gateStatus(snapshot, revision) {
  if (!snapshot) return 'MISSING';
  if (snapshot.revision !== revision || snapshot.branch !== 'main') return 'STALE';
  const gate = snapshot.projectStatus;
  const rules = gate?.conditions;
  if (gate?.status !== 'OK' || !Array.isArray(rules) || !rules.length) return 'HOLD';
  return rules.every((condition) => condition?.status === 'OK') ? 'PASS' : 'HOLD';
}
