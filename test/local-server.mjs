// A local test fixture only. There is no model or external service involved.
import { createServer } from 'node:http';
import { once } from 'node:events';
export async function localServer(t) {
  const calls = [];
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const p of req) parts.push(p);
    const message = JSON.parse(Buffer.concat(parts).toString());
    const role = calls.length % 4;
    const answers = ['SHIFT', 'FAIL', 'FIX', 'DEFECT'];
    calls.push({ url: req.url, model: message.model, prompt: message.messages.at(-1).content });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        id: 'contract-' + calls.length,
        object: 'chat.completion',
        created: 0,
        model: 'test',
        choices: [
          { index: 0, message: { role: 'assistant', content: answers[role] }, finish_reason: 'stop' },
        ],
        usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 },
      })
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return { endpoint: 'http://127.0.0.1:' + server.address().port + '/v1', calls };
}
