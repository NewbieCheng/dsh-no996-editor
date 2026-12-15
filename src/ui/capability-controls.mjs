const ENDPOINT = '/api/no996-openfilm/creation-capabilities';
const LABELS = { disabled: '已关闭', enabled: '已启用', 'not-configured': '尚未配置', 'missing-component': '缺组件', unknown: '状态不可用' };

async function loadCapabilities(change, signal) {
  const response = await fetch(ENDPOINT, {
    credentials: 'same-origin', signal,
    ...(change ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(change) } : {}),
  });
  if (!response.ok) throw new Error(change ? '未保存能力设置，请重试。' : '无法读取能力设置。');
  const result = await response.json();
  if (!Array.isArray(result.groups)) throw new Error('能力状态格式不受支持。');
  return result.groups;
}

export function createCapabilityControls(React) {
  const h = React.createElement;
  return function CapabilityControls({ Row, Badge, Switch }) {
    const [groups, setGroups] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState('');
    React.useEffect(() => {
      const controller = new AbortController();
      void loadCapabilities(undefined, controller.signal).then(setGroups).catch(failure => {
        if (!controller.signal.aborted) setError(failure.message);
      });
      return () => controller.abort();
    }, []);
    const toggle = async (id, enabled) => {
      setBusy(true); setError('');
      try { setGroups(await loadCapabilities({ id, enabled })); }
      catch (failure) { setError(failure.message); }
      finally { setBusy(false); }
    };
    return h(React.Fragment, null,
      error ? h('p', { role: 'status', 'data-no996-settings': 'notice', 'data-no996-settings-tone': 'error' }, error) : null,
      groups ? groups.map(group => h(Row, {
        key: group.id, label: group.label,
        badge: h(Badge, { tone: group.status === 'enabled' ? 'success' : 'idle' }, LABELS[group.status] ?? LABELS.unknown),
        detail: group.id === 'export' ? '只影响剪辑助手；你仍可手动导出。' : null,
      }, h(Switch, {
        checked: Boolean(group.enabled), disabled: busy,
        label: group.label, onChange: next => void toggle(group.id, next),
      }))) : !error ? h('p', { role: 'status', 'data-no996-settings': 'notice' }, '正在读取创作能力…') : null);
  };
}
