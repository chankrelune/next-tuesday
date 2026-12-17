import { AgentWorkflowRunner, FileOmegaDurableTaskJournalStore } from '@future-agi/omega-core';
import { atomicJson, readJson, fingerprint } from './store.mjs';

export async function execute({ runtime, agents, graph, input, file, onSave }) {
  const key = fingerprint({ graph, input, agents });
  const saved = readJson(file);
  if (saved && key !== saved.key) {
    throw new Error('Input changed');
  }

  if (saved?.checkpoint.phase === 'finished') {
    return saved.checkpoint.state.nodes;
  }

  const journal = { store: new FileOmegaDurableTaskJournalStore(file + '.journal'), runId: key };
  const runner = new AgentWorkflowRunner({
    journal,
    runtime,
    agents,
    durability: 'sync',
    onCheckpoint(checkpoint, context) {
      atomicJson(file, { key, checkpoint, context });
      onSave?.(checkpoint, context);
    },
  });

  const result = saved
    ? await runner.resume(graph, input, {
        checkpoint: saved.checkpoint,
        runId: saved.context.workflowRunId,
      })
    : await runner.run(graph, input);

  if (result.status !== 'succeeded') {
    const step = result.steps?.find((s) => s.status === 'failed');
    throw new Error(`Workflow ${result.status} at ${step?.nodeId ?? 'unknown node'}`, {
      cause: step?.error,
    });
  }
  const complete = readJson(file);
  if (complete?.checkpoint.phase !== 'finished') {
    throw new Error('Missing final Omega checkpoint');
  }
  return complete.checkpoint.state.nodes;
}
