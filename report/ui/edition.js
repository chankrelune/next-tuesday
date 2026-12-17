import {
  button,
  chosen,
  city,
  code,
  copyBlock,
  date,
  div,
  driftText,
  expandable,
  fact,
  filterAndGo,
  group,
  h2,
  h3,
  jump,
  label,
  manifest,
  mono,
  navigate,
  num,
  options,
  pair,
  para,
  pick,
  refresh,
  rows,
  s,
  short,
  sign,
  span,
  state,
  strong,
  tag,
  toggle,
  tr,
  tx,
} from './base.js';
import { clock } from './dial.js';
import { addPolicyLink } from './policy.js';
function strip() {
  const t = tr('Active time', '有效运行');
  return div(
    'totals',
    fact(t, span(s.jobsMs)),
    fact(tr('Time zones', '时区'), num(s.zones)),
    fact(tr('Cases checked', '测试样例'), num(s.cases)),
    fact(tr('Time shifts', '时刻偏差'), num(s.failed), s.failed ? 'red-text' : ''),
    fact(tr('Timer failures', '定时器偏差'), num(s.badTimers), s.badTimers ? 'red-text' : ''),
    fact(tr('Ambiguous starts¹', '起点待判¹'), num(s.setupExceptions))
  );
}
function pairOfTimes(point, isTimer) {
  const v = point;
  const measured = Date.parse(v.actual[1]) - Date.parse(v.origin[1]);
  const same = measured === v.weeks * 604800000;
  const canCompare = !!(same && (v.timerPassed || !v.drift));
  const asTimer = isTimer && canCompare;
  return {
    expected: asTimer ? v.actual : v.expected,
    actual: v.actual,
    drift: asTimer ? 0 : v.drift,
    asTimer,
    canCompare,
  };
}
function issuePicker(r) {
  const opts = options(r);
  return group(
    tr('Failure examples and passing control', '偏差样例和通过的对照'),
    opts.map((v, i) =>
      toggle(
        v.drift ? sign(v.drift) + tr(' min', ' 分') : tr('Control', '对照'),
        i === state.choice,
        () => {
          pick(r, i);
          refresh('variant' + i);
        },
        'variant' + i
      )
    ),
    'switches'
  );
}
function presets() {
  const places = [
    rows[0],
    rows.find((r) => r.zone === 'Australia/Lord_Howe'),
    rows.find((r) => r.zone === 'Asia/Shanghai'),
    rows.find((r) => r.zone === 'Pacific/Apia' && r.year === 2011),
  ];
  if (!places.includes(state.row)) places.push(state.row);
  const buttons = [...new Set(places.filter(Boolean))].map((r) => {
    const id = 'batch' + r.index;
    return toggle(
      city(r.zone) + (r.year === rows[0].year ? '' : ' · ' + r.year),
      r === state.row,
      () => {
        pick(r);
        refresh(id);
      },
      id
    );
  });
  buttons.push(button(tr('All zones →', '全部时区 →'), () => navigate('cases'), 'link'));
  return group(tr('Examples', '示例地区'), buttons, 'places');
}
function intentToggle(v, canCompare) {
  const hours = 168 * v.weeks;
  const local = toggle(
    tr('Same local time', '同一钟点'),
    !state.timer,
    () => {
      state.timer = false;
      refresh('wall');
    },
    'wall'
  );
  const timer = toggle(
    tr('After ' + hours + ' hours', hours + ' 小时后'),
    state.timer,
    () => {
      state.timer = true;
      refresh('timer');
    },
    'timer'
  );
  timer.disabled = !canCompare;
  return group(tr('Recurrence policy', '重复方式'), [local, timer]);
}

function timeText(p) {
  return p[0].slice(11);
}
function describedTime(text, v, accent = '') {
  return div(
    'stamp ' + accent,
    label(text),
    strong(timeText(v)),
    tx('fine', date(v[0]) + ' · UTC' + v[2])
  );
}
function meaning(point, mode) {
  const hourDiff = (Date.parse(point.expected[1]) - Date.parse(point.origin[1])) / 3600000;
  const real = Math.round(hourDiff * 1000) / 1000;
  const fixed = 168 * point.weeks;
  const start = timeText(point.origin);
  if (mode.asTimer) {
    return tr(
      'A ' +
        fixed +
        '-hour timer counts elapsed time. It ends at ' +
        timeText(mode.actual) +
        ' here, exactly as requested.',
      '定时器从 ' + start + ' 起经过 ' + fixed + ' 小时，正好在当地 ' + timeText(mode.actual) + ' 到期。'
    );
  }
  if (!mode.drift && mode.canCompare) {
    return tr(
      'In this control, the local appointment and a ' +
        fixed +
        '-hour timer land together. The same shortcut can fail in a different week.',
      '这个对照中，保持本地钟点和经过 ' + fixed + ' 小时都落在同一时刻。换一周再试，结果可能不同。'
    );
  }
  if (mode.canCompare)
    return tr(
      'The appointment should stay at ' +
        start +
        '. The interval is ' +
        real +
        ' hours. The test scheduler added ' +
        fixed +
        '.',
      '预约约定在当地 ' +
        start +
        '。两次预约实际相隔 ' +
        real +
        ' 小时，测试程序却加了 ' +
        fixed +
        ' 小时。'
    );
  return tr(
    'The recorded UTC instant differs from the requested occurrence. Check the replay before release.',
    '记录中的 UTC 时刻偏离了约定时间，发布前应回放这条样例。'
  );
}
function demoBody(r, v) {
  const mode = pairOfTimes(v, state.timer);
  const copy = meaning(v, mode);
  const result = driftText(mode.drift);
  const weeks = v.weeks === 1 ? tr('1 week', '1 周') : v.weeks + tr(' weeks', ' 周');
  const path = div(
    'path',
    tx('', date(v.origin[0], true) + ' · ' + timeText(v.origin)),
    tx('dash', '→'),
    tx('', weeks)
  );
  const head = div(
    'case-head',
    label(city(r.zone) + '  /  ' + date(mode.expected[0], true)),
    tx(mode.drift ? 'error state' : 'ok state', result)
  );
  return div(
    'hero',
    div('exhibit', clock(mode.expected[0], mode.actual[0], mode.drift)),
    div(
      'case-main',
      head,
      div(
        'compare',
        describedTime(tr('Expected', '约定'), mode.expected),
        tx('to', '→'),
        describedTime(tr('Observed', '实测'), mode.actual, mode.drift ? 'red-text' : '')
      ),
      para(copy),
      intentToggle(v, mode.canCompare)
    ),
    div(
      'case-side',
      label(tr('Starts  /  repeat after', '起点  /  间隔')),
      path,
      label(tr('Change the example', '切换样例')),
      issuePicker(r),
      pair(tr('Batch', '批次'), mono('#' + tag(r.index))),
      pair(tr('Drift / tested', '偏差 / 实测'), strong(r.failed + ' / ' + r.total)),
      pair(tr('Timer drift', '定时偏差'), num(r.badTimers)),
      jump(tr('Inspect the fix', '查看候选修复'), 'review', true)
    )
  );
}
function caseDetail(r) {
  const v = chosen();
  const mode = v && pairOfTimes(v, state.timer);
  const ex = v
    ? [
        pair(tr('Started', '起点'), mono(v.origin[1])),
        pair(tr('Expected', '预期'), mono(mode.expected[1])),
        pair(tr('Observed', '实测'), mono(v.actual[1])),
        pair(
          tr('Duration', '实际间隔'),
          (Date.parse(v.actual[1]) - Date.parse(v.origin[1])) / 3600000 + tr(' hours', ' 小时')
        ),
        pair(tr('Drift', '偏差'), sign(mode.drift) + tr(' minutes', ' 分钟')),
      ]
    : [];
  const left = div(
    'proof-block',
    h3(tr('The same example in UTC', '同一样例的 UTC 时间')),
    ...ex,
    pair(tr('Tuesday failures', '周二样例偏差'), r.primaryFailed + ' / ' + r.primary),
    pair(tr('Ledger row', '记录哈希'), code(r.digest))
  );
  const right = div(
    'proof-block',
    h3(tr('Reproduce the Tuesday matrix', '复现周二基础矩阵')),
    para(
      tr(
        'This command replays the Tuesday cases. The overnight run also includes a second weekday selected by Scout.',
        '命令只重跑周二的基础矩阵。长测还包括 Scout 选择的另一天。'
      )
    ),
    copyBlock('node src/cli.mjs replay --zone ' + r.zone + ' --year ' + r.year),
    para(
      tr(
        'Intentional regression in fixtures/scheduler.mjs. Temporal and a separate Date worker share the runtime’s time-zone database.',
        '偏差来自 fixtures/scheduler.mjs 里特意保留的错误。Temporal 和独立的 Date 子进程共用运行时的时区库。'
      )
    )
  );
  return expandable(
    tr('Reproduce this batch and inspect UTC times', '复现本批测试，核对 UTC 时间'),
    div('twins', left, right)
  );
}
function policyCard(r) {
  const main = div('policy', label(tr('01   /   Decide on the clock change', '01   /   选择时刻规则')));
  if (!r.skipped.length) {
    main.append(
      h2(tr('No disputed start in this batch.', '本批没有待判的起点。')),
      para(
        tr(
          'Some local times happen twice or do not exist. Those starts are set aside for an explicit product decision.',
          '有的时刻会在一天内出现两次，有的时刻会直接跳过。遇到这样的起点，需要产品团队明确规则。'
        )
      )
    );
    if (s.skipped)
      main.append(
        button(tr('Find an ambiguous start →', '查看待判起点 →'), () => filterAndGo('ambiguous'), 'link')
      );
    addPolicyLink(main, r);
    return main;
  }
  const [local, kind, a, b] = r.skipped[0];
  const fold = kind === 'fold';
  const question = fold
    ? tr('Which ' + local.slice(11) + '?', '选哪一个 ' + local.slice(11) + '？')
    : tr(local.slice(11) + ' never happened.', local.slice(11) + ' 被跳过了。');
  main.append(
    h2(question),
    para(
      tr(
        date(local, true) + ' · ' + r.zone + '. No automatic choice.',
        date(local, true) + ' · ' + city(r.zone) + '。程序没有代替用户选择。'
      )
    ),
    div(
      'fork',
      ...[a, b].map((v, i) =>
        div(
          '',
          label(i ? tr('Later', '较晚') : tr('Earlier', '较早')),
          mono(v.split('[')[0].replace('T', ' '))
        )
      )
    )
  );
  if (r.skipped.length > 1)
    main.append(
      expandable(
        tr('All ambiguous starts in this row', '本批全部待判起点'),
        r.skipped.map(([loc, k, ea, la]) => para(loc + ' · ' + k + ' / ' + ea + ' / ' + la))
      )
    );
  addPolicyLink(main, r);
  return main;
}
function gateSummary() {
  const labels = {
    PASS: tr('Passed', '已通过'),
    HOLD: tr('Blocked', '未通过'),
    STALE: tr('Out of date', '版本不符'),
    MISSING: tr('Local only', '仅本地复测'),
  };
  const labelText = labels[manifest.gate] || manifest.gate;
  if (manifest.capture?.id) return labelText + ' · ' + short(manifest.capture.id, 14);
  return labelText;
}
function morning() {
  const r = state.row;
  const v = chosen();
  const repaired = div(
    'policy',
    label(tr('02   /   Make the release decision', '02   /   决定能否发布')),
    h2(tr('Review before merging.', '合并前先审阅。')),
    para(
      tr(
        'Tirion’s matching proposal selected a reviewed implementation. ' +
          num(s.verified) +
          ' batches passed the local replay. ' +
          num(s.held) +
          ' batches remain on hold.',
        'Tirion 的提案匹配了预先审核的实现。' +
          num(s.verified) +
          ' 批通过了本地复测，' +
          num(s.held) +
          ' 批需要进一步排查。'
      )
    ),
    pair('SonarQube · main', mono(gateSummary())),
    jump(tr('Review evidence', '查看复测证据'), 'review')
  );
  const destinationNote =
    manifest.schema === 2
      ? tr(
          'Each batch also records target-time policy questions alongside the compatible numeric baseline.',
          '每批同时单独记录目标时刻待判问题，并保留兼容规则下的原始数值对照。'
        )
      : tr(
          'The original run used Temporal’s compatible rule at the destination.',
          '原始长测在目标时刻采用 Temporal 默认的 compatible 规则。'
        );
  return [
    strip(),
    presets(),
    v ? demoBody(r, v) : para(tr('No retained example.', '本批没有可展示的样例。')),
    caseDetail(r),
    div('twins decisions', policyCard(r), repaired),
    para(
      tr(
        '¹ Unique local start times requiring a choice. ' +
          num(s.skipped) +
          ' inputs were excluded from the measured total. ' +
          destinationNote,
        '¹ 按地区和起始时间去重。共 ' + num(s.skipped) + ' 条输入未计入实测样例。' + destinationNote
      )
    ),
  ];
}

export { morning, pairOfTimes, timeText };
