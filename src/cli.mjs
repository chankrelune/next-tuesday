import { options } from './options.mjs';
import { campaign, examine, workspace } from './campaign.mjs';
import { survey } from './survey.mjs';
import { readJson } from './store.mjs';
import { inspectExport } from './experiments.mjs';

function send(value) {
  process.stdout.write(JSON.stringify(value) + '\n');
}

async function main(settings) {
  switch (settings.action) {
    case 'inspect': {
      const { recipe, details, state, progress } = examine(workspace(settings.name));
      send({ recipe, details, head: state.parent, progress });
      break;
    }
    case 'check': {
      if (!settings.input) throw new Error('check needs --input FILE');
      const rows = readJson(settings.input);
      if (!Array.isArray(rows) || !rows.length) throw new Error('Expected a nonempty array of schedules');
      const results = rows.map(inspectExport);
      send({ results, failed: results.filter((r) => r.drift !== 0).length });
      break;
    }
    case 'replay':
      send(survey(settings.zone, settings.year));
      break;
    case 'run': {
      let halted = false;
      const stop = () => {
        halted = true;
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
      await campaign(settings, send, () => halted);
      break;
    }
    default:
      throw new Error('Unknown action. Use run, inspect, replay or check.');
  }
}
process.umask(0o077);
try {
  await main(options(process.argv.slice(2)));
} catch (e) {
  process.stderr.write('Next Tuesday: ' + e.message + '\n');
  process.exitCode = 1;
}
