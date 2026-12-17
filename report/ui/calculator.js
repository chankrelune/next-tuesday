import {
  button,
  city,
  copyBlock,
  date,
  div,
  driftText,
  element,
  expandable,
  group,
  h2,
  label,
  mono,
  openAlert,
  pair,
  para,
  refresh,
  rows,
  select,
  state,
  strong,
  toggle,
  top,
  tr,
  tx,
} from './base.js';
import { inspectExport } from '../../src/export-check.mjs';

// Manual, fictional examples only. Nothing in this panel touches the campaign,
// project files, browser storage or the network.
const examples = [
  ['America/New_York', '2026-03-03T09:00', '2026-03-10T14:00'],
  ['America/New_York', '2026-10-25T01:30', '2026-11-01T05:30'],
  ['Europe/London', '2026-03-22T01:30', '2026-03-29T01:30'],
  ['Australia/Lord_Howe', '2026-03-31T09:00', '2026-04-06T22:00'],
  ['Pacific/Apia', '2011-12-23T09:00', '2011-12-30T19:00'],
];
function initialCase(index = 0) {
  const [zone, local, utc] = examples[index];
  return { zone, local, utc, weeks: 1, intent: 'wall', policy: {}, example: index };
}
const sandbox = initialCase();
const resetCase = () => Object.assign(sandbox, initialCase());
globalThis.addEventListener('pagehide', resetCase);
const demoZones = [...new Set([...rows.map((r) => r.zone), ...examples.map((x) => x[0]), 'UTC'])].sort(
  (a, b) => a.localeCompare(b)
);
function asWireRecord() {
  const { local, zone, weeks, intent, utc, policy } = sandbox;
  return {
    sample: { zone, local, weeks, intent },
    scheduledUtc: utc + 'Z',
    ...(Object.keys(policy).length ? { policy } : {}),
  };
}
function segment(key, value, title) {
  const id = 'demo-' + key + '-' + value;
  return toggle(
    title,
    sandbox[key] === value,
    () => {
      sandbox[key] = value;
      sandbox.policy = {};
      sandbox.example = -1;
      refresh(id);
    },
    id
  );
}
function dataEntry(key, title, field) {
  const el = element('input');
  el.type = field;
  el.required = true;
  el.value = String(sandbox[key]);
  el.autocomplete = 'off';
  el.id = 'demo-' + key;
  if (field === 'number') {
    el.min = '1';
    el.max = '104';
    el.step = '1';
  } else {
    el.min = '1900-01-01T00:00';
    el.max = '2099-12-31T23:59';
    el.step = '60';
  }
  const note = element('label', 'input-label', tx('kicker', title), el);
  return { key, el, note };
}
function localInputs() {
  const values = demoZones.map((z) => [z, z]);
  const selectArea = select(tr('Time zone', '时区'), values, sandbox.zone, (z) => {
    sandbox.zone = z;
    clearPolicy();
  });
  selectArea.id = 'demo-zone';
  const local = dataEntry('local', tr('Local start', '当地起点'), 'datetime-local');
  const weeks = dataEntry('weeks', tr('Weeks', '间隔周数'), 'number');
  const utc = dataEntry('utc', tr('Scheduled result in UTC', '程序排到的时刻 · UTC'), 'datetime-local');
  const zone = element('label', 'input-label', label(tr('Time zone', '时区')), selectArea);
  const target = div('calc-output');
  const fields = [local, weeks, utc];
  function renderAnswer() {
    const valid = fields.every(({ el }) => el.value && el.validity.valid);
    target.replaceChildren(valid ? calculatorResult() : badInput());
    const title = target.querySelector('h2');
    if (title) openAlert(title.textContent);
  }
  function clearPolicy() {
    sandbox.example = -1;
    sandbox.policy = {};
    for (const b of document.querySelectorAll('.example-set .choice')) {
      b.classList.remove('on');
      b.setAttribute('aria-pressed', 'false');
    }
    renderAnswer();
  }
  for (const { key, el } of fields)
    el.addEventListener('input', () => {
      sandbox[key] = key === 'weeks' && el.value ? el.valueAsNumber : el.value;
      clearPolicy();
    });
  const intent = group(tr('Intent', '重复方式'), [
    segment('intent', 'wall', tr('Local time', '同一钟点')),
    segment('intent', 'elapsed', tr('Fixed duration', '固定时长')),
  ]);
  const inputs = div(
    'calc-form',
    div(
      'bar',
      label(tr('01  /  Schedule', '01  /  预约输入')),
      button(
        tr('Reset', '重置'),
        () => {
          resetCase();
          refresh('demo-reset');
        },
        'link',
        'demo-reset'
      )
    ),
    div('calc-grid', zone, weeks.note, local.note, utc.note),
    intent
  );
  renderAnswer();
  return div('calc-desk', inputs, target);
}
function badInput() {
  return div(
    'calc-card',
    label(tr('Input needed', '等待填写')),
    h2(tr('Check the schedule.', '检查输入')),
    para(
      tr(
        'Enter complete dates from 1900 to 2099 and a whole number of weeks from 1 to 104. Use UTC for the right-hand result.',
        '请填完整的时间和 1 至 104 的整数周数。日期范围为 1900 年至 2099 年，程序结果按 UTC 填写。'
      )
    )
  );
}
function decisionButtons(r) {
  const phase = r.phase;
  const buttons = ['earlier', 'later'].map((key) => {
    const id = 'demo-' + phase + '-' + key;
    return button(
      [
        tx('kicker', key === 'earlier' ? tr('Earlier', '较早') : tr('Later', '较晚')),
        mono(r[key].split('[')[0].replace('T', ' ')),
        mono(r[key + 'Utc'].replace('T', ' ')),
      ],
      () => {
        sandbox.policy[phase] = key;
        refresh('demo-reopen');
      },
      'decision',
      id
    );
  });
  return group(tr('Choose an instant', '指定实际时刻'), buttons, 'decision-options');
}
function needsPolicy(r) {
  const title =
    r.kind === 'fold'
      ? tr('This time occurs twice.', '这个时刻会出现两次。')
      : tr('This time is skipped.', '这个时刻会被跳过。');
  const prompt =
    r.phase === 'start' ? tr('The requested start', '预约起点') : tr('The next appointment', '下次预约');
  return div(
    'calc-card',
    label(tr('02  /  A choice is needed', '02  /  需要明确规则')),
    h2(title),
    para(prompt + ' · ', mono(r.requested.replace('T', ' ')), ' · ', city(r.sample.zone)),
    decisionButtons(r),
    para(
      tx(
        'fine',
        tr(
          'No verdict until a choice is made. Each option shows the local reading and its UTC instant.',
          '上行为当地时间，下行为 UTC。选择前不判定准时或偏移。'
        )
      )
    )
  );
}
function chosenPolicy(decisions) {
  const tips = decisions.map((d) => {
    const name = d.phase === 'start' ? tr('Start', '起点') : tr('Target', '目标');
    const choice = d.choice === 'earlier' ? tr('earlier', '较早') : tr('later', '较晚');
    return name + ' · ' + choice;
  });
  return button(
    tips.join(' / ') + '　' + tr('Change choice', '重新选择'),
    () => {
      sandbox.policy = {};
      refresh('demo-' + decisions[0].phase + '-earlier');
    },
    'link',
    'demo-reopen'
  );
}
function readyVerdict(r) {
  const correct = !r.drift;
  const actual = r.actual.local.slice(11);
  const expected = r.expected.local.slice(11);
  const times = div(
    'compare',
    div(
      'stamp',
      label(tr('Expected', '应到')),
      strong(expected),
      tx('fine', date(r.expected.local, true) + ' · UTC' + r.expected.offset)
    ),
    tx('to', '→'),
    div(
      'stamp' + (correct ? '' : ' red-text'),
      label(tr('Scheduled', '已排')),
      strong(actual),
      tx('fine', date(r.actual.local, true) + ' · UTC' + r.actual.offset)
    )
  );
  const minutes = Math.round(r.drift * 1000) / 1000;
  const rule =
    r.sample.intent === 'wall'
      ? tr('Same clock time', '同一钟点')
      : tr('After ' + 168 * r.sample.weeks + ' h', '经过 ' + 168 * r.sample.weeks + ' 小时');
  return div(
    'calc-card',
    label(tr('02  /  Result  /  ', '02  /  试算  /  '), rule),
    h2(tx(correct ? '' : 'red-text', driftText(minutes))),
    times,
    pair(tr('Expected UTC', '应到 UTC'), mono(r.expected.utc)),
    pair(tr('Scheduled UTC', '已排 UTC'), mono(r.actual.utc)),
    r.decisions.length ? chosenPolicy(r.decisions) : null
  );
}
function calculatorResult() {
  const request = asWireRecord();
  let result;
  try {
    result = inspectExport(request);
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) return badInput();
    throw error;
  }
  const expose = expandable(
    tr('Copy this CLI example', '复制为命令行测试样例'),
    div(
      'proof-block',
      para(
        tr(
          'Save this array as sample.json in the project folder. Use the export checker with Node.js 24.',
          '在项目目录将数组保存为 sample.json，用 Node.js 24 运行检查。'
        )
      ),
      copyBlock(JSON.stringify([request], null, 2), tr('Copy JSON', '复制数据')),
      copyBlock('node src/cli.mjs check --input sample.json')
    )
  );
  return div('answer', result.policyNeeded ? needsPolicy(result) : readyVerdict(result), expose);
}
function calculator(mode) {
  const names = state.zh
    ? ['纽约 · 春季', '纽约 · 重复', '伦敦 · 跳时', '豪勋爵岛', '阿皮亚']
    : ['New York · spring', 'New York · fall', 'London · gap', 'Lord Howe', 'Apia'];
  const choices = names.map((name, i) =>
    toggle(
      name,
      sandbox.example === i,
      () => {
        Object.assign(sandbox, initialCase(i));
        refresh('example-' + i);
      },
      'example-' + i
    )
  );
  const disclaimer = tr(
    'This sandbox uses your browser’s time-zone data. The run log uses a pinned server version. No calendar access, storage or upload. Use fictional times.',
    '试算使用浏览器的时区数据，长测使用记录中的固定版本。请用虚构日期。这里不读取日历，不保存或上传输入。'
  );
  return [
    top(
      tr('Check one schedule.', '试算一条预约'),
      tr(
        'Enter a local appointment and the UTC result from a scheduler. Compare the two interpretations or resolve a clock change yourself.',
        '填入当地预约和程序给出的 UTC 时刻。切换两种重复规则，看看同一条提醒会不会偏移。'
      ),
      tr('Interactive example  /  separate from the log', '互动样例  /  与长测独立')
    ),
    mode,
    group(tr('Try an example', '试用示例'), choices, 'places example-set'),
    localInputs(),
    para(disclaimer),
  ];
}

export { calculator };
