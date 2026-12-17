import { spawnSync } from 'node:child_process';
import { isAbsolute } from 'node:path';

export function request(executable, args, prompt, invoke = spawnSync) {
  if (typeof executable !== 'string' || !isAbsolute(executable)) {
    throw new TypeError('Expected an absolute executable path');
  }
  const result = invoke(executable, args, {
    input: prompt,
    encoding: 'utf8',
    timeout: 240000,
    maxBuffer: 5242880,
    env: {
      HOME: process.env.HOME,
      PATH: process.env.PATH,
      TMPDIR: process.env.TMPDIR,
      TIRION_HOME: process.env.TIRION_HOME,
      TIRION_OFFLINE: '1',
      NO_COLOR: '1',
      DO_NOT_TRACK: '1',
    },
  });

  if (result.status !== 0) {
    throw new Error(`Command failed with exit status ${result.status}`);
  }

  const output = result.stdout.split('\n').filter((line) => line.trim());
  const rows = output.map((line) => JSON.parse(line));
  if (rows.at(-1)?.data?.outcome?.status !== 'completed') {
    throw new Error('Tirion did not finish');
  }
  const text = rows
    .filter((row) => row.type === 'text_delta')
    .map((row) => row.data)
    .join('');
  if (!text.trim()) throw new Error('No Tirion proposal');
  const usage = rows.find((row) => row.type === 'session_usage')?.data?.cost;
  return { text, input: usage?.input_tokens ?? 0, output: usage?.output_tokens ?? 0 };
}
