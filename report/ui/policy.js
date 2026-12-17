import {
  audit,
  button,
  city,
  date,
  div,
  driftText,
  expandable,
  filterAndGo,
  group,
  h2,
  label,
  manifest,
  mono,
  navigate,
  num,
  openAlert,
  pair,
  para,
  pick,
  refresh,
  rows,
  select,
  state,
  strong,
  svgElement,
  tag,
  toggle,
  top,
  tr,
  tx,
} from './base.js';
// The companion audit has its own index. It never writes back to the source ledger.
const targetIndex = new Map();
const coarseYears = new Set();
const destinations = [];
for (const item of audit.rows) {
  if (item.flatWithChanges) coarseYears.add(item.index);
  if (!item.targets.length) continue;
  const ids = [];
  for (const target of item.targets) {
    const id = destinations.length;
    destinations.push({ ...target, id, batch: rows[item.index] });
    ids.push(id);
  }
  targetIndex.set(item.index, ids);
}
const groupedByZone = new Map();
for (const entry of destinations) {
  const key = entry.batch.zone;
  if (!groupedByZone.has(key)) groupedByZone.set(key, []);
  groupedByZone.get(key).push(entry);
}
const sortedPlaces = [...groupedByZone.keys()].sort((a, b) => a.localeCompare(b));
for (const entries of groupedByZone.values())
  entries.sort((a, b) => a.requested.localeCompare(b.requested) || a.weeks - b.weeks);

function inspectBoundary(r) {
  state.boundary = targetIndex.get(r.index)?.[0] ?? 0;
  state.resolve = 'undecided';
  navigate('clocks');
}
function addPolicyLink(el, r) {
  const count = targetIndex.get(r.index)?.length || 0;
  if (!count && !destinations.length) return;
  const title = count
    ? tr('Try the target time in this batch', '试选本批的目标时间')
    : tr('Explore disputed targets', '查看待判的目标时间');
  el.append(button(title + ' →', () => inspectBoundary(r), 'link open-target'));
}
const kindOfTarget = (t) => (t.kind === 'fold' ? tr('Repeated', '重复') : tr('Skipped', '跳过'));
const zulu = (stamp) => stamp.slice(0, 10) + '  ' + stamp.slice(11).replace(/:00Z$/, 'Z');
const minuteDelta = (left, right) => (Date.parse(left) - Date.parse(right)) / 60000;
const targetName = (item) => city(item.batch.zone) + ' · ' + kindOfTarget(item);
function targetNavigation(item) {
  const choose = (id, focus) => {
    state.boundary = Number(id);
    state.resolve = 'undecided';
    refresh(focus);
  };
  const pins = [
    ['America/New_York', 'fold'],
    ['Europe/London', 'gap'],
    ['Australia/Lord_Howe', 'fold'],
  ]
    .map(([zone, kind]) => destinations.find((t) => t.batch.zone === zone && t.kind === kind))
    .filter(Boolean);
  const quick = group(
    tr('Featured targets', '典型目标'),
    pins.map((t) => {
      const id = 'pin-' + t.id;
      return toggle(targetName(t), t.id === item.id, () => choose(t.id, id), id);
    }),
    'places'
  );
  const zone = item.batch.zone;
  const area = select(
    tr('Target region', '目标地区'),
    sortedPlaces.map((z) => [z, z]),
    zone,
    (z) => choose(groupedByZone.get(z)[0].id, 'policy-region')
  );
  area.id = 'policy-region';
  const times = select(
    tr('Target occurrence', '目标日期和间隔'),
    groupedByZone
      .get(zone)
      .map((t) => [
        t.id,
        t.requested.replace('T', ' ') + ' · ' + kindOfTarget(t) + ' · ' + t.weeks + tr(' wk', ' 周'),
      ]),
    item.id,
    (id) => choose(id, 'policy-slot')
  );
  times.id = 'policy-slot';
  return div('target-list', quick, div('target-picks', area, times));
}
function branchStroke(key) {
  if (state.resolve === key) return 'var(--red)';
  if (state.resolve === 'undecided') return 'var(--quiet)';
  return 'var(--line)';
}
function branchLines() {
  const attrs = {
    fill: 'none',
    'stroke-width': 2,
    'stroke-linecap': 'round',
    'vector-effect': 'non-scaling-stroke',
  };
  const svg = svgElement('svg', {
    'aria-hidden': true,
    viewBox: '0 0 128 200',
    preserveAspectRatio: 'none',
    class: 'path-fork',
  });
  for (const [i, key] of ['earlier', 'later'].entries()) {
    const y = i ? 151 : 49;
    const stroke = branchStroke(key);
    svg.append(
      svgElement('path', { ...attrs, stroke, d: 'M4 100 H25 C67 100 49 ' + y + ' 91 ' + y + ' H119' }),
      svgElement('circle', { cx: 119, cy: y, r: 4, fill: stroke })
    );
  }
  svg.append(svgElement('circle', { cx: 6, cy: 100, r: 4, fill: 'var(--red)' }));
  return svg;
}
function previewPolicy(key) {
  state.resolve = key;
  refresh('policy-' + key);
  openAlert(document.getElementById('impact').innerText);
}
function branch(item, key) {
  const isA = key === 'earlier';
  const t = item[key].split('[')[0];
  const utc = item[key + 'Utc'];
  const ts = t.slice(11, 16);
  const offset = t.slice(19);
  const selected = state.resolve === key;
  const one = div(
    'branch-title',
    label(isA ? tr('Earlier', '较早') : tr('Later', '较晚')),
    item.expected === utc ? tx('default-time', tr('Run default', '长测默认')) : null
  );
  const clockTime = div('branch-clock', strong(ts), tx('mono', 'UTC' + offset));
  const calendar = t.slice(0, 10) === item.requested.slice(0, 10) ? null : tx('fine', date(t, true));
  const parts = [one, div('branch-point', clockTime, calendar, mono(zulu(utc)))];
  const b = button(
    parts,
    () => previewPolicy(key),
    'branch' + (selected ? ' chosen' : ''),
    'policy-' + key
  );
  b.setAttribute('aria-pressed', String(selected));
  return b;
}
function impact(item) {
  const selected = state.resolve !== 'undecided';
  const picked = item[state.resolve + 'Utc'];
  const drift = selected ? minuteDelta(item.actual, picked) : null;
  const title = selected ? driftText(drift) : tr('Ask first', '先请用户选择');
  let caption;
  if (!selected)
    caption = tr(
      'The original run used the library default. Preview either choice to compare it with the observed result.',
      '原始长测沿用了时间库的默认规则。试选较早或较晚的时刻，看看实测结果离你的选择差多少。'
    );
  else if (drift)
    caption = tr(
      'The test scheduler landed at ' +
        zulu(item.actual) +
        '. Your selection would require ' +
        zulu(picked) +
        '.',
      '测试程序排到了 ' + zulu(item.actual) + '。按你的选择，应排到 ' + zulu(picked) + '。'
    );
  else
    caption = tr(
      'The observed instant matches your selection. The scheduler had no record of your preference.',
      '实测时刻恰好和你选择的一致。测试程序当时没有记录用户的偏好。'
    );
  const clear = button(
    tr('Reset choice', '撤销选择'),
    () => previewPolicy('undecided'),
    'link',
    'policy-undecided'
  );
  clear.disabled = !selected;
  const result = div('effect', h2(tx(drift ? 'red-text' : '', title)), para(caption), clear);
  result.id = 'impact';
  return result;
}
function inspectTimes(item) {
  const zone = item.batch.zone;
  const repeated = item.kind === 'fold';
  const wanted = item.requested.slice(11, 16);
  const minutes = minuteDelta(item.laterUtc, item.earlierUtc);
  const pitch = repeated
    ? tr(
        'The clock runs through ' + wanted + ' twice. The instants are ' + minutes + ' minutes apart.',
        '时钟两次走到 ' + wanted + '，两次之间相差 ' + minutes + ' 分钟。'
      )
    : tr(
        'The clock skips ' +
          wanted +
          '. The two suggested alternatives are ' +
          minutes +
          ' minutes apart.',
        '时钟跳过了 ' + wanted + '。两种平移方案相差 ' + minutes + ' 分钟。'
      );
  const request = div(
    'requested',
    label(city(zone) + '  /  ' + date(item.requested, true)),
    div('big-time' + (repeated ? '' : ' missing'), wanted),
    para(pitch)
  );
  const alternatives = group(
    tr('Preview a choice', '试选时刻'),
    [branch(item, 'earlier'), branch(item, 'later')],
    'branches'
  );
  return [div('junction', request, branchLines(), alternatives), impact(item)];
}
function auditNotes(item) {
  const totals = audit.totals;
  const row = item.batch;
  const verdict = tr('Original result', '原始结果');
  const provenance = div(
    'policy',
    label(tr('Original measurement', '原始测量')),
    h2(row.zone),
    pair(tr('Requested start', '预约起点'), mono(item.local.replace('T', ' '))),
    pair(tr('Repeat after', '间隔'), item.weeks + tr(item.weeks === 1 ? ' week' : ' weeks', ' 周')),
    pair(tr('Observed UTC', '实测 UTC'), mono(zulu(item.actual))),
    pair(verdict, driftText(item.initialDrift)),
    button(
      tr('Inspect batch ', '查看批次 ') + '#' + tag(row.index) + ' →',
      () => {
        pick(row);
        navigate('morning');
      },
      'link'
    )
  );
  const left = tr(
    'The audit found ' +
      num(totals.policies) +
      ' wall-clock requests that need a rule. The original run marked ' +
      num(totals.priorPass) +
      ' on time and ' +
      num(totals.priorDrift) +
      ' shifted. Timer checks are separate.',
    '补充复查发现 ' +
      num(totals.policies) +
      ' 条预约需要明确规则。原始长测判定其中 ' +
      num(totals.priorPass) +
      ' 条准时，' +
      num(totals.priorDrift) +
      ' 条偏移。定时器单独计数。'
  );
  const review = div(
    'policy',
    label(tr('After the run  /  independent count', '补充复查  /  单独计数')),
    h2(num(totals.gap) + tr(' skipped · ', ' 条跳过 · ') + num(totals.fold) + tr(' repeated', ' 条重复')),
    para(left),
    para(
      tr(
        'This preview never changes the run log. Refreshing clears your choice.',
        '试选只作用于当前示例。刷新即清除，原始记录始终保留。'
      )
    ),
    button(tr('Find affected batches →', '筛选涉及的批次 →'), () => filterAndGo('destination'), 'link')
  );
  return div('twins decisions', provenance, review);
}
function coverageNote() {
  const n = audit.totals.flatWithChanges;
  const intro = tr(
    'The audit enumerates time-zone transitions and checks the sampled local destinations against them. It uses the recorded time-zone data version ' +
      audit.versions.tz +
      '.',
    '复查按原时区库版本 ' + audit.versions.tz + ' 枚举时钟变化，再核对本次实际抽样的目标时刻。'
  );
  const extra =
    manifest.schema === 2 && n === 0
      ? tr(
          'In this schema 2 run, Scout inspected every time-zone transition directly instead of sampling four dates. Zero batches missed a transition.',
          '本轮 schema 2 运行由 Scout 直接遍历全部调钟日，不再只抽查四个季度日期。漏掉变化的批次为 0。'
        )
      : tr(
          'In ' +
            num(n) +
            ' batches Scout’s four offset samples looked flat, although the clock changed at other dates. The original sample schedule is preserved.',
          '有 ' +
            num(n) +
            ' 批在 Scout 抽查的四个日期偏移量都一样，其他日期却发生了变化。报告保留了长测当时采用的采样方案。'
        );
  return expandable(
    tr('How the sample was checked', '查看复查范围和抽样盲点'),
    div(
      'proof-block',
      para(intro),
      para(extra),
      n ? button(tr('Show those batches →', '查看这些批次 →'), () => filterAndGo('coarse'), 'link') : null
    )
  );
}
function clockPolicy() {
  const item = destinations[state.boundary];
  if (!item)
    return [
      top(
        tr('No disputed target.', '未发现待判目标。'),
        tr(
          'This statement covers the sampled wall-clock requests only.',
          '本结论只覆盖抽样的本地钟点预约。'
        ),
        tr('Companion audit', '补充复查')
      ),
      coverageNote(),
    ];
  const title =
    item.kind === 'fold'
      ? tr('Which ' + item.requested.slice(11) + '?', '选哪一个 ' + item.requested.slice(11) + '？')
      : tr('A time that never came.', '这一次，时针跳过去了。');
  const lead = tr(
    'A repeat lands on a clock change. Pick a candidate below to see what the test scheduler would get right or wrong.',
    '预约恰好遇上调钟。试选下面的任一时刻，核对测试程序有没有排到你想要的时间。'
  );
  return [
    top(
      title,
      lead,
      tr('Target audit  /  ', '目标复查  /  ') + num(destinations.length) + tr(' requests', ' 条预约')
    ),
    targetNavigation(item),
    ...inspectTimes(item),
    auditNotes(item),
    coverageNote(),
  ];
}

export { addPolicyLink, clockPolicy, coarseYears, inspectBoundary, targetIndex };
