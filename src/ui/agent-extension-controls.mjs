const ENDPOINT = '/api/no996-openfilm/agent-extensions';

/** Do not draw an off switch until the Host can actually enforce it. */
export function createAgentExtensionControls(React) {
  const h = React.createElement;
  return function AgentExtensionControls({ Row, Badge }) {
    const [status, setStatus] = React.useState(null);
    const [error, setError] = React.useState(false);
    React.useEffect(() => {
      const controller = new AbortController();
      void fetch(ENDPOINT, { credentials: 'same-origin', signal: controller.signal, headers: { accept: 'application/json' } })
        .then(response => { if (!response.ok) throw new Error('status unavailable'); return response.json(); })
        .then(value => {
          if (value?.tools?.supported !== false || value?.skills?.supported !== false || value?.hostMayExpose !== true) throw new Error('unsupported status');
          if (!controller.signal.aborted) setStatus(value);
        })
        .catch(() => { if (!controller.signal.aborted) setError(true); });
      return () => controller.abort();
    }, []);
    if (error) return h(Row, { label: '第三方工具与技能', badge: h(Badge, { tone: 'error' }, '状态不可用'),
      detail: '无法核实当前接入状态；请重试或检查插件状态。' });
    if (!status) return h(Row, { label: '第三方工具与技能', detail: '正在读取接入状态…' });
    const toolDetail = status.tools.blocker === 'REGISTRANT_UNVERIFIED'
      ? '无法验证每项工具由哪个插件注册；全局插件工具仍可能进入剪辑对话。'
      : '当前宿主尚未验证逐项隔离；全局插件工具仍可能进入剪辑对话。';
    const skillDetail = status.skills.blocker === 'EXPLICIT_LOAD_UNVERIFIED'
      ? '隐藏技能目录不能限制显式调用；宿主全局技能仍可能显示或被调用。技能不能授予工具权限。'
      : '宿主全局技能仍可能显示或被显式调用；此处暂不能限制。技能不能授予工具权限。';
    return h(React.Fragment, null,
      h(Row, { label: '第三方工具', badge: h(Badge, { tone: 'idle' }, '暂不可配置'),
        detail: toolDetail }),
      h(Row, { label: '第三方技能', badge: h(Badge, { tone: 'idle' }, '暂不可配置'),
        detail: skillDetail }),
    );
  };
}
