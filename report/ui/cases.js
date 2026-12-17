import {
  button,
  city,
  div,
  element,
  group,
  mono,
  navigate,
  num,
  pick,
  refresh,
  rows,
  s,
  select,
  sign,
  state,
  statusText,
  tag,
  toggle,
  top,
  tr,
  tx,
} from './base.js';
import { coarseYears, inspectBoundary, targetIndex } from './policy.js';
import { calculator } from './calculator.js';
function filters() {
  return {
    all: [tr('All batches', '全部批次'), () => true],
    drift: [tr('With drift', '出现偏差'), (r) => r.failed > 0],
    ambiguous: [tr('Ambiguous start', '起点待判'), (r) => r.skipped.length > 0],
    destination: [tr('Ambiguous target', '目标待判'), (r) => targetIndex.has(r.index)],
    coarse: [tr('FLAT with transitions', '四次抽查漏掉变化'), (r) => coarseYears.has(r.index)],
    half: [tr('30-minute shift', '半小时偏差'), (r) => r.findings.some((f) => Math.abs(f.drift) === 30)],
    day: [tr('Date line', '跨日期线'), (r) => r.findings.some((f) => Math.abs(f.drift) >= 1440)],
    held: [tr('Held', '待排查'), (r) => r.status === 'HOLD'],
    model: [tr('Agent disagreement', '判断不一致'), (r) => r.mismatch || r.checks.some((c) => !c[2])],
    clean: [tr('Clean', '无偏差'), (r) => r.status === 'CLEAN'],
  };
}
function matching() {
  const q = state.search.toLowerCase().trim().replaceAll(' ', '_');
  const accept = filters()[state.kind][1];
  return rows.filter(
    (r) =>
      (!state.year || r.year === state.year) &&
      accept(r) &&
      (!q ||
        r.zone.toLowerCase().includes(q) ||
        city(r.zone).toLowerCase().includes(q) ||
        tag(r.index) === q)
  );
}
function statusClass(status) {
  if (status === 'CLEAN') return 'ok';
  if (status === 'HOLD') return 'error';
  return 'hold';
}
function resultRow(r) {
  const label = city(r.zone) + ' · ' + r.year;
  const b = button(
    label,
    () => {
      pick(r);
      navigate('morning');
    },
    'link record',
    'row' + r.index
  );
  const list = r.findings.map((f) => sign(f.drift)).join(' / ');
  const result = tx('state ' + statusClass(r.status), statusText(r.status));
  return element(
    'tr',
    '',
    element('td', '', b, div('fine', r.zone)),
    element('td', '', r.failed + ' / ' + r.total),
    element('td', list ? 'alert' : '', list || '—'),
    element(
      'td',
      '',
      num(r.skipped.length),
      ' / ',
      targetIndex.has(r.index)
        ? button(num(targetIndex.get(r.index).length), () => inspectBoundary(r), 'link count-target')
        : tx('', '0')
    ),
    element('td', '', result),
    element('td', '', mono('#' + tag(r.index)))
  );
}
function caseGrid(target) {
  const matches = matching();
  const n = matches.length;
  const from = state.offset;
  const until = Math.min(n, from + state.limit);
  const step = (by, id) => {
    state.offset += by * state.limit;
    caseGrid(target);
    document.getElementById(id)?.focus({ preventScroll: true });
  };
  const prev = button('←', () => step(-1, 'prevPage'), 'pager', 'prevPage');
  const next = button('→', () => step(1, 'nextPage'), 'pager', 'nextPage');
  prev.disabled = from === 0;
  next.disabled = until === n;
  prev.setAttribute('aria-label', tr('Previous page', '上一页'));
  next.setAttribute('aria-label', tr('Next page', '下一页'));
  const count = tx(
    'fine',
    n ? num(from + 1) + '–' + num(until) + ' / ' + num(n) : tr('No matching batch', '未找到匹配的批次')
  );
  count.setAttribute('role', 'status');
  const header = [
    tr('Time zone · year', '时区 · 年份'),
    tr('Shifts / total', '偏差 / 实测'),
    tr('Drift · min', '偏差分钟'),
    tr('Starts / targets', '待判起点 / 目标'),
    tr('Outcome', '结论'),
    tr('Batch', '批次'),
  ].map((x) => {
    const cell = element('th', '', x);
    cell.scope = 'col';
    return cell;
  });
  const table = element(
    'table',
    'data-table',
    element('caption', 'sr', tr('Overnight batches', '夜间测试记录')),
    element('thead', '', element('tr', '', header)),
    element('tbody', '', matches.slice(from, until).map(resultRow))
  );
  const wrap = div('table-wrap', table);
  wrap.tabIndex = 0;
  wrap.setAttribute('aria-label', tr('Scrollable results table', '可滚动的结果表'));
  target.replaceChildren(
    div('bar', count, group(tr('Pages', '分页'), [prev, next], 'pages')),
    n ? wrap : div('empty', tr('Try another city, year or filter.', '试试别的地区、年份或筛选条件。'))
  );
}
function records() {
  const contents = div('list');
  caseGrid(contents);
  const reset = () => {
    state.offset = 0;
    caseGrid(contents);
  };
  const search = element('input', 'query');
  search.type = 'search';
  search.placeholder = tr('Search a city, zone or batch', '搜索城市、时区或批次');
  search.setAttribute('aria-label', search.placeholder);
  search.value = state.search;
  search.addEventListener('input', () => {
    state.search = search.value;
    reset();
  });
  const menu = select(
    tr('Filter', '筛选'),
    Object.entries(filters()).map(([key, v]) => [key, v[0]]),
    state.kind,
    (v) => {
      state.kind = v;
      reset();
    }
  );
  const year = select(
    tr('Start year', '起始年'),
    [[0, tr('All years', '全部年份')], ...s.years.map((y) => [y, y])],
    state.year,
    (v) => {
      state.year = Number(v);
      reset();
    }
  );
  const clear = button(
    tr('Reset', '重置'),
    () => {
      menu.value = 'all';
      year.value = '0';
      search.value = '';
      Object.assign(state, { year: 0, kind: 'all', search: '' });
      reset();
      search.focus();
    },
    'link'
  );
  return [
    top(
      tr('Every time zone.', '逐个时区查看'),
      tr(
        'Select a city to inspect a measured example. Start years describe the fixture, not when the test ran.',
        '点城市查看真实样例。年份指测试日程的起始年，运行时间单独记录。'
      ),
      num(s.batches) + tr(' batches  /  ', ' 批  /  ') + s.years.length + tr(' start years', ' 个起始年')
    ),
    selectMode(),
    div('filters', search, menu, year, clear),
    contents,
  ];
}

function selectMode() {
  const entries = [
    ['records', tr('Run results', '长测记录')],
    ['try', tr('Check a schedule', '试算一条预约')],
  ];
  return group(
    tr('Case source', '样例来源'),
    entries.map(([key, name]) =>
      toggle(
        name,
        state.caseMode === key,
        () => {
          state.caseMode = key;
          refresh('mode-' + key);
        },
        'mode-' + key
      )
    ),
    'case-mode pills'
  );
}
function casebook() {
  return state.caseMode === 'try' ? calculator(selectMode()) : records();
}

export { casebook };
