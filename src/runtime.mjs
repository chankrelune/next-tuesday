import {
  OmegaRuntime,
  ProviderRegistry,
  ChatCompletionsCompatibleProvider,
} from '@future-agi/omega-core';

export function engine(baseUrl, model = 'default_model') {
  const url = new URL(baseUrl);
  if (
    url.hostname !== '127.0.0.1' ||
    url.protocol !== 'http:' ||
    url.pathname !== '/v1' ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    baseUrl !== url.href
  ) {
    throw new Error('Unexpected URL');
  }
  const providers = new ProviderRegistry();
  providers.register(
    new ChatCompletionsCompatibleProvider({
      id: 'local',
      model,
      baseUrl,
      timeoutMs: 120000,
      fetch: (endpoint, options) => {
        if (String(endpoint) !== baseUrl + '/chat/completions') throw new Error('Unexpected URL');
        return fetch(endpoint, { ...options, redirect: 'error' });
      },
    })
  );
  return new OmegaRuntime({ providers, streaming: 'off', autoTracing: false, modelRetry: false });
}
