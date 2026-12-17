import { morning, pairOfTimes, timeText } from './edition.js';
import { casebook } from './cases.js';
import { clockPolicy } from './policy.js';
import { review } from './review.js';
import { shift } from './shift.js';
import { restart } from './restart.js';
import {
  button,
  chosen,
  city,
  date,
  div,
  driftText,
  element,
  expandable,
  here,
  label,
  manifest,
  navigate,
  openAlert,
  pick,
  progress,
  refresh,
  registerView,
  rows,
  s,
  short,
  source,
  state,
  time,
  tr,
  tx,
} from './base.js';
import { brandMark } from './dial.js';
const tabs = { morning, cases: casebook, clocks: clockPolicy, review, shift, restart };
function header() {
  const product = div('identity', brandMark(), tx('title', 'Next Tuesday'));
  const heading = element('h1', 'sr', tr('Next Tuesday morning report', 'Next Tuesday 日历回归早报'));
  const names = {
    morning: tr('Morning report', '早报'),
    cases: tr('Cases', '样例库'),
    clocks: tr('Clock policy', '目标时刻'),
    review: tr('Repair', '修复'),
    shift: tr('Run log', '运行记录'),
    restart: tr('Recovery', '中断恢复'),
  };
  const nav = element(
    'nav',
    'sections',
    Object.keys(tabs).map((key) => {
      const action = button(names[key], () => navigate(key), 'nav', 'tab-' + key);
      if (state.page === key) action.setAttribute('aria-current', 'page');
      return action;
    })
  );
  nav.setAttribute('aria-label', tr('Report sections', '报告章节'));
  const lang = button(
    tr('中文', 'EN'),
    () => {
      state.zh = !state.zh;
      refresh('lang');
    },
    'lang',
    'lang'
  );
  lang.setAttribute('aria-label', tr('切换到中文', 'Switch to English'));
  const dateline = div('dateLine', tx('dot'), tx('', tr('Local only', '仅本机')), lang);
  return [
    element('header', '', product, nav, dateline),
    state.page === 'morning' ? heading : null,
  ].filter(Boolean);
}
function footer() {
  const text = tr(
    'Synthetic appointments. No calendar or network access.',
    '虚构日程，未访问个人日历或联网。'
  );
  const notices = expandable(
    tr('Third-party notices', '组件许可'),
    source.notices.map((item) => div('proof-block', label(item.name), element('pre', 'raw', item.text)))
  );
  notices.className = 'notices';
  return div(
    'credits',
    element(
      'footer',
      '',
      tx('fine', text),
      tx('mono', manifest.name + ' / ' + short(progress.parent, 12))
    ),
    notices
  );
}
function mastline() {
  const flag = s.complete ? tr('Run complete', '运行结束') : tr('Snapshot', '过程快照');
  const stamp = progress.asOf;
  return div(
    'mast',
    label(
      'Nº ' +
        String(s.batches).padStart(4, '0') +
        '   /   ' +
        flag +
        '   •   ' +
        date(stamp, true) +
        '   ' +
        time(stamp) +
        ' UTC'
    ),
    tx('dataset', tr('Seeded regression   /   read-only', '预设回归样例   /   只读'))
  );
}
function drawReport(focus) {
  document.documentElement.lang = state.zh ? 'zh-CN' : 'en';
  document.title = tr('Next Tuesday · Morning report', 'Next Tuesday · 日历回归早报');
  const view = tabs[state.page]();
  const main = element('main', state.page, mastline(), view);
  main.id = 'content';
  const skip = element('a', 'skip', tr('Skip to report', '跳到报告'));
  skip.href = '#content';
  here.replaceChildren(skip, ...header(), main, footer());
  document.getElementById('loading').hidden = true;
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  const nav = here.querySelector('.sections');
  const active = nav.querySelector('[aria-current]');
  if (nav.scrollWidth > nav.clientWidth) {
    nav.scrollLeft = active.offsetLeft - nav.offsetLeft - (nav.clientWidth - active.offsetWidth) / 2;
  }
  const v = chosen();
  if (state.page === 'morning' && v) {
    const mode = pairOfTimes(v, state.timer);
    openAlert(
      city(state.row.zone) +
        ' ' +
        timeText(mode.expected) +
        ' → ' +
        timeText(mode.actual) +
        ' ' +
        driftText(mode.drift)
    );
  } else openAlert(main.querySelector('h1')?.textContent || '');
}
registerView(drawReport);
pick(rows[0]);
refresh();
