import { fileURLToPath } from 'node:url';
import { options } from './options.mjs';
import { survey } from './survey.mjs';
import { readJson } from './store.mjs';
import { confinePath } from './safe-path.mjs';
import { inspectBatch } from './export-check.mjs';

const usage = [
  'Next Tuesday / synthetic calendar regression lab',
  'node src/cli.mjs check --input fixtures/export.json',
  'node src/cli.mjs replay --zone America/New_York --year 2026',
  'node src/cli.mjs run --name test --limit 3 [--endpoint http://127.0.0.1:18746/v1]',
  'node src/cli.mjs inspect --name test',
  'See README.md for the model, gate capture and evidence export.',
].join('\n');

function send(value) {
  process.stdout.write(JSON.stringify(value) + '\n');
}

async function run(settings, write, signals) {
  const { campaign } = await import('./campaign.mjs');
  let halted = false;
  const finish = () => {
    halted = true;
  };
  signals.on('SIGINT', finish);
  signals.on('SIGTERM', finish);
  try {
    return await campaign(settings, write, () => halted);
  } finally {
    signals.off('SIGINT', finish);
    signals.off('SIGTERM', finish);
  }
}

export async function main(settings, write = send, signals = process) {
  switch (settings.action) {
    case 'inspect': {
      const { examine, workspace } = await import('./campaign.mjs');
      const { recipe, details, state, progress } = examine(workspace(settings.name));
      return write({ recipe, details, head: state.parent, progress });
    }
    case 'check': {
      if (!settings.input) throw new Error('check needs --input FILE');
      return write(inspectBatch(readJson(confinePath(settings.input))));
    }
    case 'replay':
      return write(survey(settings.zone, settings.year));
    case 'run':
      return run(settings, write, signals);
    default:
      throw new Error('Unknown action. Use run, inspect, replay or check.');
  }
}

export async function cli(args) {
  if (!args.length || (args.length === 1 && ['--help', 'help', '-h'].includes(args[0]))) {
    process.stdout.write(usage + '\n');
    return;
  }
  await main(options(args));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.umask(0o077);
  try {
    await cli(process.argv.slice(2));
  } catch (error) {
    process.stderr.write('Next Tuesday: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
