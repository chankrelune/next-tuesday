const data = document.getElementById('data');
const source = await (await fetchBytes(data.textContent)).json();
data.remove();

function fetchBytes(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const raw = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(raw);
}

const { manifest, progress, rows, summary: s, recovery, proposal, audit } = source;
const here = document.getElementById('app');
const state = {
  caseMode: 'records',
  zh: document.documentElement.lang === 'zh-CN',
  page: 'morning',
  row: rows[0],
  choice: 0,
  timer: false,
  search: '',
  kind: 'all',
  year: 0,
  offset: 0,
  limit: 10,
  cutIndex: 0,
  boundary: 0,
  resolve: 'undecided',
};
const tr = (en, zh) => (state.zh ? zh : en);
const num = (n) => n.toLocaleString('en-US');
const pad = (n) => String(n).padStart(2, '0');
function sign(n) {
  if (n > 0) return '+' + n;
  if (n < 0) return '−' + Math.abs(n);
  return '0';
}
const short = (v, n = 12) => v.slice(0, n);
const time = (iso) => iso.slice(11, 19);
const span = (ms) =>
  [Math.floor(ms / 3600000), Math.floor(ms / 60000) % 60, Math.floor(ms / 1000) % 60].map(pad).join(':');
const tag = (n) => String(n).padStart(6, '0');
const zoneCity = (z) => z.split('/').at(-1).replaceAll('_', ' ');
const cnCities = new Map([
  ['America/New_York', '纽约'],
  ['Australia/Lord_Howe', '豪勋爵岛'],
  ['Asia/Shanghai', '上海'],
  ['Pacific/Apia', '阿皮亚'],
  ['Europe/London', '伦敦'],
  ['Africa/Casablanca', '卡萨布兰卡'],
  ['Asia/Kathmandu', '加德满都'],
]);
const city = (z) => (state.zh && cnCities.has(z) ? cnCities.get(z) : zoneCity(z));
function date(local, year = false) {
  const parts = local.split('T')[0].split('-').map(Number);
  const [y, m, d] = parts;
  if (state.zh) return (year ? y + '年' : '') + m + '月' + d + '日';
  const month = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[m - 1];
  return month + ' ' + d + (year ? ', ' + y : '');
}
function element(name, cls, ...content) {
  const node = document.createElement(name);
  if (cls) node.className = cls;
  for (const part of content.flat(2)) {
    if (part !== null && part !== undefined && part !== false)
      node.append(part instanceof Node ? part : String(part));
  }
  return node;
}
const div = (cls, ...kids) => element('div', cls, ...kids);
const tx = (cls, ...kids) => element('span', cls, ...kids);
const label = (...v) => tx('kicker', ...v);
const para = (...v) => element('p', '', ...v);
const strong = (...v) => element('strong', '', ...v);
const mono = (...v) => tx('mono', ...v);
const code = (...v) => element('code', '', ...v);
const h1 = (...v) => element('h1', '', ...v);
const h2 = (...v) => element('h2', '', ...v);
const h3 = (...v) => element('h3', '', ...v);
function button(title, action, cls = '', id) {
  const b = element('button', cls, title);
  b.type = 'button';
  if (id) b.id = id;
  b.addEventListener('click', action);
  return b;
}
function toggle(title, pressed, action, id) {
  const b = button(title, action, pressed ? 'choice on' : 'choice', id);
  b.setAttribute('aria-pressed', String(pressed));
  return b;
}
function jump(title, page, primary = false) {
  const b = button(title, () => navigate(page), primary ? 'action primary' : 'action');
  b.append(tx('arrow', '↗'));
  b.dataset.go = page;
  return b;
}
function group(title, children, cls = 'pills') {
  const g = div(cls, children);
  g.setAttribute('role', 'group');
  g.setAttribute('aria-label', title);
  return g;
}
function expandable(title, children, open = false) {
  const el = element('details', '', element('summary', '', title), children);
  el.open = open;
  return el;
}
function svgElement(name, attrs = {}, ...kids) {
  const v = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [k, value] of Object.entries(attrs)) v.setAttribute(k, String(value));
  v.append(...kids);
  return v;
}
function fact(key, value, accent = '') {
  return div('fact', label(key), strong(tx(accent, value)));
}
function pair(key, value, cls = '') {
  return div('line ' + cls, tx('key', key), tx('value', value));
}
function top(title, caption, over) {
  return div('heading', div('', label(over), h1(title)), para(caption));
}
const firstOption = (r) => {
  const positive = r.findings.findIndex((f) => f.drift > 0);
  return positive === -1 ? 0 : positive;
};
function pick(row, choice = firstOption(row)) {
  state.row = row;
  state.choice = choice;
  state.timer = false;
}
function options(row) {
  return [...row.findings, ...(row.control ? [row.control] : [])];
}
function chosen() {
  return options(state.row)[state.choice];
}
function driftText(minutes) {
  if (minutes === 0) return tr('On time', '准时');
  const magnitude = Math.abs(minutes);
  const units = magnitude % 1440 === 0 ? [magnitude / 1440, 'day', '天'] : [magnitude, 'min', '分钟'];
  const [n, en, cn] = units;
  if (state.zh) return (minutes > 0 ? '晚了 ' : '早了 ') + n + ' ' + cn;
  return n + ' ' + en + (en === 'day' && n !== 1 ? 's' : '') + (minutes > 0 ? ' late' : ' early');
}
function statusText(v) {
  return (
    { HOLD: tr('Held', '待排查'), REVIEW: tr('For review', '待审阅'), CLEAN: tr('No drift', '未偏移') }[
      v
    ] || v
  );
}
const promptText = () => tr('Copy command', '复制指令');
function copyBlock(content, title = promptText()) {
  const block = element('pre', 'command', code(content));
  const b = button(
    title,
    async () => {
      try {
        await navigator.clipboard.writeText(content);
        b.textContent = tr('Copied', '已复制');
      } catch {
        const r = document.createRange();
        r.selectNodeContents(block);
        const sel = globalThis.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
        b.textContent = tr('Selected · Ctrl/Cmd+C', '已选中，请按 Ctrl/Cmd+C');
      }
    },
    'copy'
  );
  return div('copyLine', block, b);
}
function openAlert(text) {
  document.getElementById('live').textContent = text;
}

let draw;
function registerView(callback) {
  draw = callback;
}
function refresh(focus) {
  draw(focus);
}
function navigate(page) {
  state.page = page;
  refresh('tab-' + page);
  globalThis.scrollTo({ top: 0, behavior: 'instant' });
}
function filterAndGo(kind) {
  Object.assign(state, { caseMode: 'records', year: 0, kind, offset: 0, search: '' });
  navigate('cases');
}
function select(labelText, choices, active, onchange) {
  const el = element(
    'select',
    '',
    choices.map(([value, title]) => {
      const option = element('option', '', title);
      option.value = value;
      option.selected = String(active) === String(value);
      return option;
    })
  );
  el.setAttribute('aria-label', labelText);
  el.addEventListener('change', () => onchange(el.value));
  return el;
}

export {
  audit,
  button,
  chosen,
  city,
  code,
  copyBlock,
  date,
  div,
  driftText,
  element,
  expandable,
  fact,
  filterAndGo,
  group,
  h1,
  h2,
  h3,
  here,
  jump,
  label,
  manifest,
  mono,
  navigate,
  num,
  openAlert,
  options,
  pad,
  pair,
  para,
  pick,
  progress,
  proposal,
  recovery,
  refresh,
  registerView,
  rows,
  s,
  select,
  short,
  sign,
  source,
  span,
  state,
  statusText,
  strong,
  svgElement,
  tag,
  time,
  toggle,
  top,
  tr,
  tx,
};
