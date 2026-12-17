import {workflow} from './workflow.mjs';

export function makeGraph(steps, tools) {
  const flow = workflow(steps);
  flow.nodes.forEach(node => {
    if (tools.includes(node.id)) {
      node.kind = 'tool';
      delete node.config.agentId;
      node.config.tool = node.id;
    }
  });
  return flow;
}
