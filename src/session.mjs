import { join } from 'node:path';
import { engine } from './runtime.mjs';
import { makeGraph } from './graph.mjs';
import { registerTools, agentsFor } from './crew.mjs';
import { execute } from './run.mjs';
import { readJson, fingerprint } from './store.mjs';
import { once } from './cache.mjs';
import { scoutQuestion, profile } from './profile.mjs';
import { prompts, decision, reportLine, reviewLine, editorialLine } from './handoff.mjs';
import { measure, compress, retest } from './experiments.mjs';
import { propose } from './repair.mjs';
import { classify } from './classify.mjs';

const stages = ['scout', 'scan', 'triage', 'reduce', 'reviewer', 'repair', 'editor'];
export const graph = makeGraph(stages, ['scan', 'reduce', 'repair']);
const crew = agentsFor(prompts);
function bindEffects(path, emit) {
  const file = (name) => join(path, name + '.json');
  return {
    value(name) {
      const row = readJson(file(name));
      if (!row || row.digest !== fingerprint(row.value)) throw new Error('Broken effect: ' + name);
      return row.value;
    },
    async save(name, key, make) {
      const value = await once(file(name), key, make);
      emit('effect', { stage: name, digest: fingerprint(value) });
      return value;
    },
  };
}

function handlers(settings, task, store) {
  return {
    async scan(text) {
      const scout = decision(text, ['SHIFT', 'FLAT'], 'SHIFT');
      const scan = await store.save('observations', { task, scout }, () => ({
        scout,
        ...measure(task, scout.choice),
      }));
      return reportLine(scan.stats);
    },
    async reduce(text) {
      const triage = decision(text, ['PASS', 'FAIL'], 'FAIL');
      const scan = store.value('observations');
      const mini = await store.save('witnesses', { digest: scan.digest, triage }, () => ({
        triage,
        ...compress(scan, triage.choice),
      }));
      if (settings.quality.blocked) {
        return (
          'Independent check on main requires HOLD. Gate action ' +
          settings.quality.action +
          '. Failing metrics ' +
          settings.quality.failed.length +
          '. Choose HOLD.'
        );
      }
      return reviewLine(mini.checks.disagreements, scan.stats.failed, scan.stats.groups);
    },
    async repair(text) {
      const reviewer = decision(text, ['HOLD', 'FIX', 'PASS'], 'HOLD');
      const scan = store.value('observations');
      const mini = store.value('witnesses');
      await store.save('resolution', { digest: scan.digest, reviewer, gate: settings.gate }, async () => {
        const sound = mini.checks.disagreements === 0 && !mini.checks.unpaired && !scan.stats.badTimers;
        const first = mini.findings[0];
        const go =
          !settings.quality.blocked && first && sound && reviewer.accepted && reviewer.choice === 'FIX';
        const proposal = go && (await propose(settings.repairs, first, settings.tirion, settings.emit));
        const patch = proposal ? retest(task, scan.scout.choice, scan, proposal) : null;
        const status = classify(
          scan.stats,
          mini.checks,
          scan.skipped.filter((row) => row.sample.local.endsWith('T09:00')).length,
          patch
        );
        const gateBlocks = settings.quality.blocked;
        return { reviewer, patch, status: gateBlocks ? 'HOLD' : status, gateBlocks };
      });
      return editorialLine(scan);
    },
  };
}

export async function session(settings, task) {
  const { folder, emit, jobId, model, endpoint } = settings;
  const { zone, year } = task;
  const store = bindEffects(folder, emit);
  const runtime = registerTools(engine(endpoint, model), handlers(settings, task, store));
  const file = join(folder, 'omega.json');
  const nodes = await execute({
    runtime,
    agents: crew,
    graph,
    file,
    input: { input: scoutQuestion(zone, year), sessionId: jobId },
    onSave(c, context) {
      emit('checkpoint', {
        phase: c.phase,
        last: c.completedNodeIds.at(-1),
        step: c.superstep,
        id: context.workflowRunId,
        next: c.nextNodeIds,
      });
    },
  });
  const scan = store.value('observations');
  const mini = store.value('witnesses');
  const resolution = store.value('resolution');
  const editor = decision(nodes.editor.content, ['HEALTHY', 'DEFECT'], 'DEFECT');
  const ids = Object.fromEntries(stages.map((name) => [name, nodes[name].id]));
  return {
    jobId,
    zone,
    year,
    offsets: profile(zone, year),
    digest: scan.digest,
    ids,
    stats: scan.stats,
    primary: scan.primary,
    primaryFailures: scan.standardFailed,
    checked: scan.tested,
    skipped: scan.skipped,
    differences: scan.differences,
    findings: mini.findings,
    adjacent: scan.adjacent,
    canary: mini.canary,
    policyNeeded: scan.skipped.length > 0 || scan.targets.length > 0,
    targets: scan.targets,
    decisions: { scout: scan.scout, triage: mini.triage, reviewer: resolution.reviewer, editor },
    independentReview: {
      triageMismatch:
        !mini.triage.accepted || (scan.stats.failed ? 'FAIL' : 'PASS') !== mini.triage.choice,
      editMismatch: !editor.accepted || (scan.stats.failed ? 'DEFECT' : 'HEALTHY') !== editor.choice,
    },
    status: resolution.status,
    gate: settings.gate,
    action: settings.quality.action,
    patch: resolution.patch,
  };
}
