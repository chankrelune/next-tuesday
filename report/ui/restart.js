import {
  button,
  code,
  div,
  element,
  expandable,
  fact,
  group,
  h1,
  h2,
  label,
  mono,
  num,
  pad,
  pair,
  para,
  recovery,
  refresh,
  state,
  strong,
  tag,
  time,
  top,
  tr,
  tx,
} from './base.js';
function cutText(point) {
  switch (point) {
    case 'effect':
      return [
        tr('After the tool write', '工具写入后'),
        tr(
          'Observations were on disk. The workflow had not yet saved its next checkpoint. The file kept the exact same modification time and digest across restart.',
          '观察结果已落盘，工作流还没保存下一个检查点。恢复后文件的修改时间和摘要都没变。'
        ),
      ];
    case 'render':
      return [
        tr('After the ledger append', '账本写入后'),
        tr(
          'The second row was durable, but the progress counter was behind. Restart read the ledger and began at batch 2. Both prior rows stayed untouched.',
          '第 2 条记录已写完，进度计数还没来得及更新。重启读取账本，从编号 2 接着运行，前两条记录保持不变。'
        ),
      ];
    case 'checkpoint':
      return [
        tr('After agent triage', '分流完成后'),
        tr(
          'Three nodes had finished. Omega resumed at Reduce. The Scout, Scan and Triage IDs matched before and after the interruption.',
          '三个节点已完成。Omega 直接从 Reduce 继续，Scout、Scan 和 Triage 的标识与中断前一致。'
        ),
      ];
    default:
      return [
        tr('Completed', '运行结束'),
        tr('The last process exited with code 0.', '最后一个进程退出码为 0。'),
      ];
  }
}
function cutEvidence(r) {
  switch (state.cutIndex) {
    case 0:
      return [
        pair('SHA-256', code(r.effectAfter.digest)),
        pair(tr('Bytes', '字节数'), num(r.effectAfter.bytes)),
        pair(tr('Before · mtime', '中断前 · mtime'), mono(String(r.effectBefore.mtime))),
        pair(tr('After · mtime', '恢复后 · mtime'), mono(String(r.effectAfter.mtime))),
      ];
    case 1:
      return r.committedAfter.map((a, index) => pair('#' + tag(index) + ' · SHA-256', code(a.digest)));
    case 2:
      return r.resumedNodes.map((n) => pair(n.id, code(n.after)));
    default:
      return [
        pair(tr('Ledger head', '账本末端'), code(r.head)),
        pair(tr('Total', '样例数'), num(r.details.total)),
      ];
  }
}
function restart() {
  if (!recovery) return [h1(tr('No recovery record.', '尚无恢复测试记录。'))];
  const r = recovery;
  const cells = r.attempts.map((x, i) => {
    const [title] = cutText(x.point);
    const b = button(
      [
        label(pad(i + 1) + '   /   ' + time(x.end)),
        strong(title),
        tx('sub', tr('Start at #', '从编号 ') + r.starts[i]),
        tx('mono', x.signal || 'EXIT ' + x.code),
      ],
      () => {
        state.cutIndex = i;
        refresh('cut' + i);
      },
      'stop' + (state.cutIndex === i ? ' selected' : ''),
      'cut' + i
    );
    b.setAttribute('aria-pressed', String(state.cutIndex === i));
    return b;
  });
  const current = r.attempts[state.cutIndex];
  const [title, caption] = cutText(current.point);
  return [
    top(
      tr('Three cuts. One ledger.', '中断三次，记录只写一次。'),
      tr(
        'A separate recovery test used the same engine. The harness sent a real SIGKILL at three boundaries and restarted the process after each one.',
        '另一次独立试验使用同一版引擎。测试程序在三个不同阶段真实发送 SIGKILL，每次随后重启进程。'
      ),
      tr('Pull the plug   /   UTC', '中断恢复测试   /   UTC')
    ),
    group(tr('Choose an interruption', '选择中断点'), cells, 'stops'),
    div(
      'twins decisions cut-detail',
      div(
        'policy',
        label(current.signal || 'EXIT 0'),
        h2(title),
        para(caption),
        pair(tr('Process', '进程'), mono('PID ' + current.pid)),
        pair(tr('Start / end', '开始 / 结束'), mono(time(current.start) + ' → ' + time(current.end)))
      ),
      div('policy', label(tr('Verified against the recovery record', '与恢复报告核对')), cutEvidence(r))
    ),
    div(
      'totals three',
      fact(tr('Start positions', '重启位置'), r.starts.join(' → ')),
      fact(tr('Committed once', '唯一记录'), r.commits.join(' · ')),
      fact(tr('Samples', '样例'), num(r.details.total))
    ),
    expandable(
      tr('Inspect the complete test record', '查看完整中断记录'),
      element('pre', 'raw', JSON.stringify(r, null, 2))
    ),
  ];
}

export { restart };
