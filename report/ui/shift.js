import {
  code,
  div,
  expandable,
  fact,
  h2,
  label,
  manifest,
  mono,
  num,
  pair,
  para,
  progress,
  rows,
  s,
  short,
  source,
  span,
  svgElement,
  tag,
  time,
  top,
  tr,
  tx,
} from './base.js';
function activity() {
  const n = s.slots.length;
  const high = Math.max(1, ...s.slots.map((p) => p.cases));
  const graph = svgElement('svg', {
    class: 'bars',
    viewBox: '0 0 1000 110',
    preserveAspectRatio: 'none',
    role: 'img',
    'aria-label': tr(
      'Checks completed by ten-minute UTC window. Red shows drift.',
      '每十分钟完成的样例，红色为有偏差的部分。'
    ),
  });
  const w = 1000 / Math.max(n, 5);
  const gap = Math.min(6, w / 5);
  s.slots.forEach(({ at, cases, failed }, i) => {
    const x = w * i + gap / 2;
    const height = (cases / high) * 106;
    const red = (failed / high) * 106;
    const g = svgElement(
      'g',
      {},
      svgElement('title', {}, time(at) + ' UTC · ' + num(failed) + ' / ' + num(cases)),
      svgElement('rect', { x, y: 110 - height, width: w - gap, height: height - red, class: 'black' })
    );
    if (red) g.append(svgElement('rect', { x, y: 110 - red, width: w - gap, height: red, class: 'red' }));
    graph.append(g);
  });
  return div(
    'activity',
    div(
      'bar',
      label(tr('Samples per 10 min · UTC', '每 10 分钟完成的样例 · UTC')),
      tx('fine', tr('Pass', '通过'), ' ▪   ', tx('red-text', tr('Shift', '偏差'), ' ▪'))
    ),
    graph,
    div('bar', mono(time(manifest.started)), mono(time(progress.asOf))),
    expandable(
      tr('Read the numbers', '展开分时记录'),
      s.slots.map((e) =>
        pair(
          time(e.at) + ' UTC',
          num(e.batches) + tr(' batches  ·  ', ' 批  ·  ') + num(e.failed) + ' / ' + num(e.cases)
        )
      )
    )
  );
}
function stageSignal(r, decision, index) {
  if (decision) return decision[1];
  const fallback = [
    null,
    num(r.total),
    null,
    r.findings.length,
    null,
    r.repair?.[0] ? tr('Verified', '已复测') : '—',
  ];
  return fallback[index];
}
function shiftTitle() {
  if (s.continuous) return tr('A full shift.', '一次完整长测');
  if (s.complete) return tr('Target reached.', '已达到目标时长');
  return tr('Run log.', '运行记录');
}
function pipeline() {
  const items = [
    [
      'Scout',
      manifest.schema === 2
        ? tr('Select an extra probe using offsets and transitions.', '结合时差和调钟日选取额外样例。')
        : tr('Select an extra probe from four offsets.', '根据四个季度的时差选择额外样例。'),
    ],
    ['Scan', tr('Measure local and elapsed schedules.', '测量本地钟点和固定间隔。')],
    ['Triage', tr('Route suspected failures to reduction.', '判断是否出现偏差，交给缩减工具。')],
    ['Reduce', tr('Minimize drift examples and pair timers.', '缩小偏差样例，配对检查定时器。')],
    ['Reviewer', tr('Request a fix, pass or hold.', '建议修复、放行或暂停。')],
    ['Repair', tr('Check the Tirion match and retest.', '核对 Tirion 建议，复测已审核的实现。')],
    ['Editor', tr('Classify the report, checked against counts.', '归类结果，再用实测计数核对。')],
  ];
  const r = rows[0];
  const recorded = source.trace.filter((e) => e.phase === 'after_superstep');
  const lane = items.map(([name, what], i) => {
    const id = name.toLowerCase();
    const done = recorded.find((e) => e.last === id);
    const decision = r.checks.find((q) => q[0] === id);
    const output = stageSignal(r, decision, i);
    return div(
      'event',
      mono(done ? time(done.utc) : '—'),
      tx(i % 2 ? 'tool' : 'agent', name),
      tx('brief', what),
      tx('mono signal', output),
      code(short(r.ids[id], 18) + '…')
    );
  });
  return div(
    'lane',
    div(
      'bar',
      h2(tr('One handoff, end to end.', '一批任务的七次交接')),
      label('#' + tag(r.index) + '   /   ' + r.zone)
    ),
    lane,
    para(
      tr(
        'Four Omega agents. Three tools. Times are UTC. The full, ordered event stream and row identifiers are in the compressed run log.',
        '四个 Omega 智能体和三个工具。时间均为 UTC。完整事件顺序和标识保存在压缩日志中。'
      )
    )
  );
}
function shift() {
  const title = shiftTitle();
  return [
    top(
      title,
      tr(
        'Only measured batch time counts. Startup, idle intervals between jobs and stalled batches over five minutes earn no credit.',
        '只累计实测批次用时。启动、批次之间的等待和超过五分钟的异常批次都不计时。'
      ),
      manifest.name + ' / OMEGA ' + manifest.versions.omega
    ),
    div(
      'totals',
      fact(tr('Active time', '有效运行'), span(s.jobsMs)),
      fact(tr('Wall time', '自然经过'), span(s.wall)),
      fact(tr('Starts', '启动次数'), num(s.starts.length)),
      fact(tr('Checkpoints', '检查点'), num(s.checkpoints)),
      fact(tr('Retries', '工作流重试'), num(s.retry)),
      fact(tr('Events', '日志事件'), num(s.events))
    ),
    activity(),
    pipeline(),
    expandable(
      tr('Time, versions and chain of custody', '核验时间、版本和记录链'),
      div(
        'twins',
        div(
          'proof-block',
          pair(tr('Start', '启动'), mono(manifest.started)),
          pair(tr('Snapshot', '快照'), mono(progress.asOf)),
          pair(tr('Stop reason', '结束原因'), mono(progress.reason || tr('Live snapshot', '过程快照'))),
          pair(
            tr('Runtime', '环境'),
            'Node ' +
              manifest.versions.node +
              ' · ICU ' +
              manifest.versions.icu +
              ' · tz ' +
              manifest.versions.tz
          ),
          pair(tr('Model', '模型'), mono(manifest.modelLabel))
        ),
        div(
          'proof-block',
          pair('Git', code(manifest.revision)),
          pair('SHA-256', code(progress.parent)),
          pair(tr('Recipe', '运行配置'), code(manifest.recipe)),
          manifest.schema === 2
            ? pair(tr('Prepared results reused', '复用待登记结果'), num(s.reusedStages))
            : null,
          manifest.schema === 2
            ? pair(tr('Recovered receipts', '恢复后补登记'), num(s.reconciled))
            : null,
          para(
            tr(
              'The hash chain detects inconsistent records. It does not authenticate the author or prove what happened outside this process.',
              '哈希链可检查记录的一致性，不能证明作者身份或进程之外的活动。'
            )
          )
        )
      )
    ),
    expandable(
      tr('Agent disagreements and cross-checks', '模型分歧与独立核对'),
      div(
        'proof-block',
        pair(tr('Triage or editor mismatch · batches', '分流或归类不符 · 批'), num(s.agentDifferences)),
        pair(tr('Invalid choices · decisions', '无效输出 · 次'), num(s.fallbacks)),
        pair(tr('Date worker differences · cases', '与 Date 进程不一致 · 例'), num(s.datesDisagree)),
        pair(
          tr('Tuesday matrix · failures / tested', '周二基础矩阵 · 偏差 / 实测'),
          num(s.primaryFailed) + ' / ' + num(s.primary)
        ),
        pair(
          tr('Additional probes · failures / tested', '额外探测 · 偏差 / 实测'),
          num(s.failed - s.primaryFailed) + ' / ' + num(s.cases - s.primary)
        )
      )
    ),
  ];
}

export { shift };
