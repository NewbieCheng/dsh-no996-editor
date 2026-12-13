export function createRightStudioPanel(React) {
  const h = React.createElement;
  const { useState } = React;

  return function RightStudioPanel({
    activeTarget,
    workMode,
    sessions = [],
    candidates = [],
    teamBoard,
    exportJob,
    models = [],
    onWorkModeChange,
    onBindAndOpenNative,
    onOpenSession,
    onAcceptCandidate,
    onRejectCandidate,
    onQueueExport,
    onCancelExport,
    onConfigureTeam,
    onCreateTeamTask,
    onReconcileTeam,
  }) {
    const [tab, setTab] = useState('director');
    const [execMode, setExecMode] = useState('single');
    const [draftPrompt, setDraftPrompt] = useState('');
    const [taskTitle, setTaskTitle] = useState('');

    const rootSession = sessions.find(s => s.address?.kind !== 'child') ?? sessions[0] ?? null;

    const handleFirstSend = async () => {
      if (!activeTarget) return;
      const token = `draft-${Date.now().toString(36)}`;
      await onBindAndOpenNative(token, draftPrompt.trim() || '总导演对话');
      setDraftPrompt('');
    };

    return h('div', { style: { display: 'flex', flexDirection: 'column', height: '100%' }, 'data-no996-source': 'right.panel' },
      h('div', { className: 'no996-ns-topbar', style: { padding: '6px 8px' } },
        h('div', { className: 'no996-ns-tabs' },
          [
            { id: 'director', label: '导演' },
            { id: 'team', label: `团队${teamBoard?.tasks?.length ? ` (${teamBoard.tasks.length})` : ''}` },
            { id: 'artifacts', label: `成果${candidates.filter(c => c.status === 'pending').length ? ` (${candidates.filter(c => c.status === 'pending').length})` : ''}` },
          ].map(t => h('button', {
            key: t.id,
            type: 'button',
            className: `no996-ns-tab${tab === t.id ? ' active' : ''}`,
            onClick: () => setTab(t.id),
          }, t.label)),
        ),
      ),
      h('div', { className: 'no996-ns-scroll' },
        tab === 'director' && h('div', null,
          h('div', { className: 'no996-ns-card' },
            h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '工作模式'),
            h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 } },
              [
                { id: 'auto', label: '自动' },
                { id: 'discuss', label: '仅讨论' },
                { id: 'plan', label: '出方案' },
                { id: 'produce', label: '动手剪辑' },
              ].map(m => h('button', {
                key: m.id,
                type: 'button',
                className: `no996-ns-tab${workMode === m.id ? ' active' : ''}`,
                onClick: () => onWorkModeChange(m.id),
              }, m.label)),
            ),
            h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap' } },
              [
                { id: 'single', label: '单智能体' },
                { id: 'delegate', label: '自动委派' },
                { id: 'team', label: '团队' },
              ].map(e => h('button', {
                key: e.id,
                type: 'button',
                className: `no996-ns-tab${execMode === e.id ? ' active' : ''}`,
                onClick: () => setExecMode(e.id),
              }, e.label)),
            ),
          ),

          h('div', { className: 'no996-ns-card' },
            h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '导演对话'),
            models.length > 0
              ? h('div', { style: { fontSize: 11, opacity: 0.75, marginBottom: 6 } }, `可用模型: ${models.slice(0, 3).map(m => m.label || m.id).join(' / ')}`)
              : null,
            sessions.length > 0
              ? h('div', { style: { marginBottom: 8 } },
                sessions.map(s => h('div', {
                  key: s.sessionKey,
                  style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0' },
                },
                  h('span', { style: { fontSize: 12 } }, `${s.address?.kind === 'child' ? '↳ ' : '💬 '}${s.title}`),
                  h('button', {
                    type: 'button',
                    className: 'no996-ns-btn primary',
                    onClick: () => onOpenSession(s.sessionKey),
                  }, '打开对话'),
                )),
              )
              : h('div', { style: { fontSize: 12, opacity: 0.7, marginBottom: 8 } }, '开始对话，让 AI 帮你规划分镜与剪辑。'),
            h('textarea', {
              className: 'no996-ns-input',
              rows: 3,
              placeholder: '描述你想制作的视频内容或修改要求…',
              value: draftPrompt,
              onChange: (e) => setDraftPrompt(e.target.value),
              style: { marginBottom: 6 },
            }),
            h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
              h('button', {
                type: 'button',
                className: 'no996-ns-btn primary',
                disabled: !activeTarget,
                onClick: handleFirstSend,
              }, '开始创作'),
            ),
          ),
        ),

        tab === 'team' && h('div', null,
          !rootSession
            ? h('div', { className: 'no996-ns-card' }, '请先在「导演」页发起或绑定一个根会话，团队任务板依附于真实存活的根会话。')
            : h(React.Fragment, null,
              h('div', { className: 'no996-ns-card' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 } },
                  h('strong', null, 'DSH AgentTeams 状态'),
                  h('span', { className: 'no996-ns-badge' }, teamBoard?.available ? (teamBoard.enabled ? '已开启' : '未开启') : '宿主未挂载'),
                ),
                teamBoard?.available
                  ? h('div', { style: { display: 'flex', gap: 6 } },
                    h('button', {
                      type: 'button',
                      className: 'no996-ns-btn',
                      onClick: () => onConfigureTeam(rootSession.sessionKey, !teamBoard.enabled),
                    }, teamBoard.enabled ? '关闭团队开关' : '开启团队开关'),
                    h('button', {
                      type: 'button',
                      className: 'no996-ns-btn',
                      onClick: () => onReconcileTeam(rootSession.sessionKey),
                    }, '核对状态'),
                  )
                  : h('div', { style: { fontSize: 12, opacity: 0.7 } }, '当前环境未挂载 agentTeams 服务，已自动降级为只读视图。'),
              ),
              h('div', { style: { display: 'flex', gap: 6, marginBottom: 8 } },
                h('input', {
                  className: 'no996-ns-input',
                  placeholder: '新建团队任务标题…',
                  value: taskTitle,
                  onChange: (e) => setTaskTitle(e.target.value),
                }),
                h('button', {
                  type: 'button',
                  className: 'no996-ns-btn primary',
                  disabled: !taskTitle.trim() || !teamBoard?.available,
                  onClick: async () => {
                    await onCreateTeamTask(rootSession.sessionKey, taskTitle.trim());
                    setTaskTitle('');
                  },
                }, '建任务'),
              ),
              (teamBoard?.tasks || []).map(task => h('div', { key: task.id, className: 'no996-ns-card' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between' } },
                  h('strong', null, task.title),
                  h('span', { className: 'no996-ns-badge' }, `${task.status} · r${task.revision}`),
                ),
                task.owner ? h('div', { style: { fontSize: 11, opacity: 0.75, marginTop: 4 } }, `认领者: ${task.owner}`) : null,
              )),
            ),
        ),

        tab === 'artifacts' && h('div', null,
          h('div', { className: 'no996-ns-card' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 } },
              h('strong', null, '无头成片导出'),
              h('button', {
                type: 'button',
                className: 'no996-ns-btn primary',
                disabled: !activeTarget || workMode === 'discuss' || workMode === 'plan' || exportJob?.status === 'running',
                onClick: onQueueExport,
              }, exportJob?.status === 'running' ? '导出中…' : '导出 MP4'),
            ),
            exportJob
              ? h('div', { style: { fontSize: 12 } },
                h('div', null, `任务: ${exportJob.outputName} · 状态: ${exportJob.status}${exportJob.verified ? ' (已校验)' : ''}`),
                exportJob.error ? h('div', { style: { color: '#f87171', marginTop: 4 } }, exportJob.error) : null,
                exportJob.status === 'running'
                  ? h('button', { type: 'button', className: 'no996-ns-btn', style: { marginTop: 6 }, onClick: () => onCancelExport(exportJob.jobId) }, '取消导出')
                  : null,
              )
              : h('div', { style: { fontSize: 12, opacity: 0.7 } }, '点击导出将通过本地 FFmpeg 无头渲染并校验音视频流。'),
          ),

          h('div', { style: { fontWeight: 600, margin: '10px 0 6px' } }, `候选版本 (${candidates.length})`),
          candidates.length === 0
            ? h('div', { style: { fontSize: 12, opacity: 0.65 } }, '暂无待审阅候选版本。')
            : candidates.map(cand => h('div', { key: cand.id, className: 'no996-ns-card' },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: 4 } },
                h('strong', { style: { fontSize: 12 } }, cand.summary || cand.id),
                h('span', { className: 'no996-ns-badge' }, cand.status),
              ),
              h('div', { style: { fontSize: 11, opacity: 0.7, marginBottom: 6 } }, `基线: ${cand.baseRevision} · 来源: ${cand.createdBy}`),
              cand.status === 'pending'
                ? h('div', { style: { display: 'flex', gap: 6 } },
                  h('button', { type: 'button', className: 'no996-ns-btn primary', onClick: () => onAcceptCandidate(cand.id) }, '接纳合并'),
                  h('button', { type: 'button', className: 'no996-ns-btn', onClick: () => onRejectCandidate(cand.id) }, '驳回'),
                )
                : null,
            )),
        ),
      ),
    );
  };
}
