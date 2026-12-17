import {
  code,
  div,
  element,
  expandable,
  h2,
  h3,
  jump,
  label,
  manifest,
  mono,
  num,
  pad,
  pair,
  para,
  proposal,
  s,
  strong,
  time,
  top,
  tr,
  tx,
} from './base.js';
function attempts() {
  if (!proposal)
    return para(tr('No saved Tirion proposal for this run.', '这轮没有可查看的 Tirion 提案。'));
  return div(
    'attempts',
    proposal.history.map((a, i) =>
      div(
        'try',
        label('0' + (i + 1)),
        mono(time(a.started) + ' → ' + time(a.ended)),
        tx('fine', a.input + ' in / ' + a.output + ' out'),
        tx(
          'state ' + (a.accepted ? 'ok' : 'hold'),
          a.accepted ? tr('Matched', '已匹配') : tr('Rejected', '已拒绝')
        )
      )
    )
  );
}
function selectionNote(approved) {
  if (!approved) return null;
  if (manifest.schema === 1)
    return para(
      tr(
        'The original proposal hash describes a compact patch. The local replay used the reviewed function shown here. The two files differ.',
        '首版记录的提案哈希对应简写补丁。本地复测用的是上方预审函数，两份源码并不相同。'
      )
    );
  const title =
    approved.selection === 'wall-expression'
      ? tr('Selected expression', '匹配的表达式')
      : tr('Selected module', '匹配的模块');
  return expandable(title, element('pre', 'raw', approved.answer));
}
function lineClass(line) {
  if (line.includes('days:')) return 'added';
  if (line.includes('hours:')) return 'kept';
  return '';
}
function repairBoard() {
  const approved = proposal?.history.find((item) => item.accepted);
  const snippet = approved?.code;
  const lines = snippet
    ?.trimEnd()
    .split('\n')
    .map((line) => div(lineClass(line), line));
  return div(
    'review-board',
    div(
      'patch',
      label(tr('Local candidate   /   src/candidate.mjs', '本地复测实现   /   src/candidate.mjs')),
      element('pre', 'snippet', element('code', '', lines || ['—'])),
      para(
        tr(
          'The day branch preserves local time. The hour branch keeps the duration. The fixture remains deliberately broken for reproduction.',
          '按天递增保留本地钟点，按小时递增保留固定间隔。测试样本保留原始缺陷，方便复现。'
        )
      )
    ),
    div(
      'policy',
      label(tr('Omega  →  Tirion   /   UTC', 'Omega  →  Tirion   /   UTC')),
      attempts(),
      para(
        tr(
          'A matching response selects the pre-reviewed function. The tool never executes model text. The decision is cached for this fixture and reused across batches.',
          '提案匹配后才选择预先审核的函数。工具不会执行模型返回的文本。同一测试程序只申请一次修复，后续各批复用判断。'
        )
      ),
      selectionNote(approved),
      pair(
        tr('Locally verified batches', '本地复测通过的批次'),
        num(s.verified) + ' / ' + num(s.patches)
      ),
      pair(tr('Failures after replay', '复测仍失败的样例'), num(s.remaining) + ' / ' + num(s.retested))
    )
  );
}
function gateDetails() {
  if (!manifest.capture) return null;
  const { source, project, id, analysedAt, capturedAt, lines, projectStatus } = manifest.capture;
  return expandable(
    tr('View main analysis', '查看主分支检查'),
    div(
      'proof-block',
      pair(tr('Service', '服务'), code(source)),
      pair(tr('Project', '项目'), code(project)),
      pair(tr('Analysis', '检查编号'), code(id)),
      pair(tr('Analysed', '分析时间'), mono(analysedAt)),
      pair(tr('Captured', '读取时间'), mono(capturedAt)),
      pair(tr('Lines of code', '代码行数'), num(lines)),
      pair(tr('Workflow action', '工作流动作'), code(manifest.gatePolicy.action)),
      ...projectStatus.conditions.map((c) => pair(c.metricKey, code(c.status)))
    ),
    true
  );
}
function release() {
  const gate = manifest.gate;
  const gateLabels = {
    MISSING: tr('No capture', '没有记录'),
    PASS: tr('Passed at runtime', '当时通过'),
    STALE: tr('Out of date', '版本不符'),
    HOLD: tr('Blocked', '未通过'),
  };
  return div(
    'review-board lower',
    div(
      'policy',
      label('SonarQube  /  main'),
      h2(gateLabels[gate] || gate),
      para(
        tr(
          'This is the gate captured at the start of this run. A local replay cannot certify a release. Require an unmodified passing check for the exact revision on main.',
          '这里显示启动时记录的门禁状态。本地复测不能证明发布合格。主分支对应提交仍须通过未修改的正式门禁。'
        )
      ),
      pair(tr('Merge', '合并'), strong(tr('None', '未合并'))),
      pair(tr('Revision', '代码版本'), code(manifest.revision)),
      gateDetails()
    ),
    div(
      'policy',
      label(tr('Review queue', '待审阅')),
      h2(num(s.review) + tr(' batches to review.', ' 批待审阅。')),
      para(
        tr(
          'Check destination times at clock changes. This run separated ambiguous starts; destination gaps or folds still used the library’s default rule.',
          '重点核对时钟变化后的目标时间。本轮把有歧义的起点单列，遇到跳过或重复的目标时间时仍沿用时间库的默认规则。'
        )
      ),
      jump(tr('Inspect target times', '查看目标时刻'), 'clocks')
    )
  );
}
function review() {
  const detail = proposal
    ? expandable(
        tr('Read the prompts and response fingerprints', '查看提示词与应答指纹'),
        proposal.history.map((attempt, i) =>
          div(
            'proof-block',
            h3('Tirion  /  ' + pad(i + 1)),
            element('pre', 'raw', attempt.prompt),
            pair(tr('Answer hash', '应答哈希'), code(attempt.answerHash))
          )
        )
      )
    : null;
  return [
    top(
      tr('A fix for review.', '待审阅的修复'),
      tr(
        'Omega requests a constrained proposal for a known scheduling error. A passing replay leaves the decision with a person.',
        'Omega 为已知日程错误请求受约束的修复建议。通过复测后，由人决定是否采用。'
      ),
      tr('Repair desk   /   no automatic merge', '修复记录   /   不自动合并')
    ),
    repairBoard(),
    release(),
    detail,
  ].filter(Boolean);
}

export { review };
