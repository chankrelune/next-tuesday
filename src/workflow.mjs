export function workflow(roles) {
  if (!Array.isArray(roles) || roles.length === 0) {
    throw new TypeError('Empty array provided');
  }

  if (new Set(roles).size !== roles.length) {
    throw new TypeError('Duplicate names provided');
  }

  const nodes = roles.map((id, index) => ({
    id,
    kind: 'agent',
    config: {
      agentId: id,
      ...(index === 0 ? {} : { inputFrom: `nodes.${roles[index - 1]}.content` }),
    },
  }));

  const edges = roles.slice(1).map((target, i) => ({
    id: `handoff-${i}`,
    source: roles[i],
    target,
  }));

  return {
    id: 'next-tuesday',
    name: 'Next Tuesday',
    nodes,
    edges,
    entryNodeIds: [roles[0]],
    outputNodeId: roles.at(-1),
  };
}
