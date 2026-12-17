export function registerTools(runtime, handlers) {
  for (const [name, handler] of Object.entries(handlers)) {
    runtime.tools.register({
      name,
      description: `Calendar QA: ${name}`,
      inputSchema: { type: 'object', properties: { input: { type: 'string' } }, required: ['input'] },
      mutating: false,
      annotations: { idempotent: true, destructive: false },
      execute: async ({ input }) => handler(input),
    });
  }
  return runtime;
}

export function agentsFor(prompts) {
  return Object.entries(prompts).map(([id, instructions]) => ({
    id,
    name: id,
    instructions,
    model: 'local',
    tools: [],
  }));
}
