import { workflow } from './workflow.mjs';

export function makeGraph(steps, tools) {
  const flow = workflow(steps);
  flow.nodes.forEach((node) => {
    if (tools.includes(node.id)) {
      node.kind = 'tool';
      node.config = { tool: node.id, inputFrom: node.config.inputFrom };
    }
  });
  return flow;
}
