const PROJECT_ID = /^[A-Za-z0-9_-]{6,40}$/;
const CONVERSATION_ID = /^[A-Za-z0-9_-]{1,64}$/;

export async function readWorkspaceEditingTarget(sessionId, signal, request = globalThis.fetch, open = false) {
  const response = await request('/api/no996-openfilm/editing-session-target', {
    method: 'POST', credentials: 'same-origin', signal,
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sessionId, ...(open ? { open: true } : {}) }),
  });
  if (!response.ok) throw new Error('EDITING_TARGET_UNAVAILABLE');
  const { target } = await response.json();
  if (target === null) return null;
  if (typeof target?.projectId !== 'string' || !PROJECT_ID.test(target.projectId) ||
      typeof target?.conversationId !== 'string' || !CONVERSATION_ID.test(target.conversationId) ||
      typeof target?.archived !== 'boolean' || (target.editor !== undefined && target.editor !== 'cut')) throw new Error('EDITING_TARGET_INVALID');
  return target;
}

export async function openWorkspaceEditingTarget({ sessionId, signal, readTarget, selectPanel, navigate }) {
  if (signal.aborted) return false;
  const target = await readTarget(sessionId, signal);
  if (signal.aborted || !target || target.archived) return false;
  selectPanel();
  if (target.editor === 'cut') navigate(target.projectId, target.conversationId, 'cut');
  else navigate(target.projectId, target.conversationId);
  return true;
}

// DSH's own Session header gives us the native sessionId. No DOM row inspection,
// workspace opening, session creation or modification of DSH's current session.
// Normal DSH sessions MUST NEVER see "重试定位剪辑会话" or any editing action on
// unknown/unverified/error/timeout/offline states.
export function createWorkspaceEditingAction(React, { t, layout, navigate, request = globalThis.fetch }) {
  const h = React.createElement;
  return function WorkspaceEditingAction({ sessionId }) {
    const [state, setState] = React.useState(null);
    const active = React.useRef(null);
    React.useEffect(() => {
      setState(null);
      if (typeof sessionId !== 'string' || !sessionId) return undefined;
      const controller = new AbortController();
      active.current = controller;
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
      void readWorkspaceEditingTarget(sessionId, signal, request).then(target => {
        if (!controller.signal.aborted) {
          setState(target ? { sessionId, target } : null);
        }
      }).catch(() => {
        if (!controller.signal.aborted) setState(null);
      });
      return () => controller.abort();
    }, [sessionId]);
    if (state?.sessionId !== sessionId || !state?.target) return null;
    const { opening, target } = state;
    const archived = target?.archived === true;
    const label = archived ? t('editingTargetArchived') : t(target?.editor === 'cut' ? 'editingTargetEditor' : 'editingTargetOpen');
    return h('button', {
      type: 'button', disabled: archived || opening, title: label,
      'data-no996-editing-resume': sessionId,
      style: { paddingInline: '6px', minHeight: '24px', color: 'var(--dsw-alias-label-primary)', whiteSpace: 'nowrap' },
      onClick: async () => {
        const controller = active.current;
        if (!controller || controller.signal.aborted) return;
        const navigation = layout.beginNavigation();
        const signal = AbortSignal.any([navigation, controller.signal, AbortSignal.timeout(12000)]);
        setState({ sessionId, target, opening: true });
        try {
          const opened = await openWorkspaceEditingTarget({
            sessionId, signal, readTarget: (id, cancel) => readWorkspaceEditingTarget(id, cancel, request, true),
            selectPanel: () => layout.selectPanel('no996-openfilm'), navigate,
          });
          if (!controller.signal.aborted) setState(opened ? { sessionId, target, opening: false } : null);
        } catch {
          if (!controller.signal.aborted) setState({ sessionId, target, opening: false });
        }
      },
    }, opening ? t('editingTargetOpening') : label);
  };
}
