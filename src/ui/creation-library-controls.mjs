// Local creation library: skills and prompt snippets, scoped to a person or a
// film project. The UI is a filterable list plus one inline editor; the native
// project <select> is replaced by the shared searchable Select control.
//
// Import accepts one file (opens the editor for review), many files, a folder,
// or a drag-and-drop batch. Batch imports save each skill disabled by default.
const API = '/api/no996-openfilm/creation-library';
const S = 'data-no996-settings';
const empty = () => ({ kind: 'skill', title: '', body: '', projectId: '', enabled: false, projectDefault: false });

async function request(change, signal) {
  const response = await fetch(API, {
    credentials: 'same-origin', signal,
    ...(change ? {
      method: 'POST', body: JSON.stringify(change), headers: { 'content-type': 'application/json' },
    } : {}),
  });
  const value = await response.json().catch(() => ({}));
  if (!response.ok || !Array.isArray(value.entries)) throw new Error(value.message ?? '无法读取或保存本地创作库。');
  return value.entries;
}

async function readSkillFile(file) {
  if (!/\.md$/i.test(file.name)) throw new Error('只支持 Markdown（.md）技能文件。');
  if (file.size > 64 * 1024) throw new Error('文件不能超过 64 KB。');
  const body = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
  if (body.length > 16_000) throw new Error('正文不能超过 16,000 个字符。');
  const heading = body.match(/^#\s+([^\r\n]+)/m)?.[1]?.trim();
  const title = (heading || (file.name.toLowerCase() === 'skill.md' ? '' : file.name.replace(/\.md$/i, ''))).slice(0, 80);
  return { title, body };
}

export function createCreationLibraryControls(React) {
  const h = React.createElement;
  return function CreationLibraryControls({
    Badge, Btn, Input, Textarea, Select, Field, Switch, Icon, EmptyState, Segmented,
  }) {
    const [rows, setRows] = React.useState(null);
    const [projects, setProjects] = React.useState([]);
    const [draft, setDraft] = React.useState(null);
    const [busy, setBusy] = React.useState(false);
    const [error, setError] = React.useState('');
    const [confirmId, setConfirmId] = React.useState(null);
    const [filter, setFilter] = React.useState('all');
    const [dragging, setDragging] = React.useState(false);
    const [importing, setImporting] = React.useState(null);
    const [editorCollapsed, setEditorCollapsed] = React.useState(false);
    React.useEffect(() => {
      const controller = new AbortController();
      void request(undefined, controller.signal).then(setRows).catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
      void fetch('/api/no996-openfilm/editing-sessions', { credentials: 'same-origin', signal: controller.signal })
        .then(response => (response.ok ? response.json() : null)).then(data => {
          if (Array.isArray(data?.projects)) setProjects(data.projects.filter(item => typeof item.projectId === 'string'));
        }).catch(() => {});
      return () => controller.abort();
    }, []);
    const patch = value => setDraft(current => (current ? { ...current, ...value } : null));
    const openDraft = value => { setDraft(value); setEditorCollapsed(false); setConfirmId(null); setError(''); };
    const persist = async change => {
      setBusy(true); setError('');
      try { setRows(await request(change)); setDraft(null); setConfirmId(null); }
      catch (failure) { setError(failure.message); }
      finally { setBusy(false); }
    };
    const edit = ({ source: _source, ...item }) => openDraft(item);
    const names = new Map(projects.map(project => [project.projectId, project.name]));

    const importFiles = async fileList => {
      const files = [...(fileList || [])];
      if (!files.length) return;
      if (files.length === 1) {
        try { openDraft({ ...empty(), ...(await readSkillFile(files[0])) }); }
        catch (failure) { setError(failure.message); }
        return;
      }
      setBusy(true); setError(''); setDraft(null);
      let entries = rows;
      let done = 0;
      const failed = [];
      setImporting({ done, total: files.length });
      for (const file of files) {
        try {
          const parsed = await readSkillFile(file);
          entries = await request({ action: 'save', entry: { ...empty(), ...parsed } });
          done += 1;
        } catch (failure) {
          failed.push(`${file.name}: ${failure.message}`);
        }
        setImporting({ done, total: files.length });
      }
      setRows(entries);
      setImporting(null);
      setBusy(false);
      if (failed.length) setError(`${failed.length} 个文件未导入：${failed.slice(0, 3).join('；')}${failed.length > 3 ? '…' : ''}`);
    };

    const fileInput = (directory) => h('label', { [S]: 'file-picker' },
      h(Icon, { name: directory ? 'folder' : 'upload' }),
      h('span', null, directory ? '选择文件夹' : '选择文件'),
      h('input', {
        type: 'file', accept: '.md,text/markdown', multiple: true,
        ...(directory ? { webkitdirectory: '', directory: '' } : {}),
        disabled: busy, style: { display: 'none' },
        onChange: event => { const files = event.target.files; event.target.value = ''; void importFiles(files); },
      }),
    );

    const visible = (rows || []).filter(item => filter === 'all' || item.kind === filter);
    const scopeOptions = [
      { value: '', label: '个人（所有剪辑项目可选）', group: '范围' },
      ...projects.map(project => ({ value: project.projectId, label: project.name, group: '项目' })),
      ...(draft?.projectId && !names.has(draft.projectId)
        ? [{ value: draft.projectId, label: '当前指定项目', group: '项目' }] : []),
    ];

    return h(React.Fragment, null,
      h('p', { [S]: 'row-detail' }, '启用后可在剪辑对话按 / 选用。技能仅导入 Markdown 正文，不执行脚本，也不读取同目录的其他文件。'),
      error ? h('p', { [S]: 'notice', 'data-no996-settings-tone': 'error', role: 'alert' }, error) : null,
      h('div', { [S]: 'toolbar' },
        h(Segmented, {
          value: filter, label: '创作库筛选',
          options: [{ value: 'all', label: '全部' }, { value: 'skill', label: '技能' }, { value: 'prompt', label: '提示词' }],
          onChange: setFilter,
        }),
        h('span', { [S]: 'toolbar-spacer' }),
        rows && !draft ? h(Btn, { icon: 'upload', onClick: () => setDraft(empty()), disabled: busy }, '导入技能') : null,
        rows && !draft ? h(Btn, { icon: 'edit', onClick: () => openDraft({ ...empty(), kind: 'prompt' }), disabled: busy }, '新建提示词') : null,
      ),
      rows === null && !error ? h('p', { [S]: 'notice', role: 'status' }, '正在读取本地创作库…') : null,
      rows && !rows.length && !draft ? h(EmptyState, {
        icon: 'sparkles', title: '创作库还是空的',
        hint: '把 Markdown 技能拖进来，或写一条创作提示词，按 / 在剪辑对话里选用。',
        action: h(Btn, { variant: 'primary', icon: 'plus', onClick: () => setDraft(empty()) }, '导入技能'),
      }) : null,
      visible.map(item => h('div', { key: item.id, [S]: 'entry' },
        h('div', { [S]: 'entry-head' },
          h(Icon, { name: item.kind === 'skill' ? 'sparkles' : 'edit', size: 13 }),
          h('span', { [S]: 'entry-title' }, item.title),
          h(Badge, { tone: item.enabled ? 'success' : 'idle' }, item.enabled ? '已启用' : '已停用'),
        ),
        h('div', { [S]: 'entry-meta' },
          `${item.kind === 'skill' ? '技能' : '提示词'} · ${item.projectId ? names.get(item.projectId) ?? '指定项目' : '个人'}${item.projectDefault ? ' · 项目默认' : ''}`),
        h('div', { [S]: 'entry-actions' },
          h(Btn, { size: 'sm', disabled: busy, onClick: () => edit(item) }, '查看与编辑'),
          confirmId === item.id
            ? h(React.Fragment, null,
              h(Btn, { size: 'sm', variant: 'danger', disabled: busy, onClick: () => void persist({ action: 'delete', id: item.id }) }, '确认删除'),
              h(Btn, { size: 'sm', onClick: () => setConfirmId(null) }, '取消'))
            : h(Btn, { size: 'sm', disabled: busy, onClick: () => { setConfirmId(item.id); setDraft(null); } }, '删除'),
        ),
      )),
      draft ? h('form', {
        [S]: 'editor',
        ...(editorCollapsed ? { [`${S}-collapsed`]: '1' } : {}),
        onSubmit: event => { event.preventDefault(); void persist({ action: 'save', entry: draft }); },
      },
        h('div', { [S]: 'editor-head' },
          h('span', { [S]: 'editor-title' }, draft.title ? `编辑：${draft.title}` : draft.kind === 'skill' ? '导入技能' : '新建创作提示词'),
          h(Badge, { tone: 'brand' }, draft.kind === 'skill' ? '技能' : '提示词'),
          h(Btn, { size: 'sm', variant: 'quiet', onClick: () => setEditorCollapsed(value => !value) }, editorCollapsed ? '展开' : '收起'),
        ),
        editorCollapsed ? h('div', { [S]: 'editor-collapsed-hint' }, '已收起；点「展开」继续编辑，或直接保存当前内容。') : h(React.Fragment, null,
          draft.kind === 'skill' ? h('div', { [S]: 'dropzone',
            ...(dragging ? { [`${S}-active`]: '1' } : {}),
            onDragOver: event => { event.preventDefault(); setDragging(true); },
            onDragLeave: () => setDragging(false),
            onDrop: event => { event.preventDefault(); setDragging(false); void importFiles(event.dataTransfer?.files); },
          },
            h('span', { [S]: 'dropzone-icon' }, h(Icon, { name: 'upload', size: 18 })),
            h('div', { [S]: 'dropzone-title' }, '把 Markdown 技能拖到这里'),
            h('div', { [S]: 'dropzone-hint' }, '也可以从本机选择文件或整个文件夹；一次多个文件会批量导入，技能默认停用。'),
            h('div', { [S]: 'dropzone-actions' }, fileInput(false), fileInput(true)),
            importing ? h('div', { [S]: 'editor-collapsed-hint', role: 'status' }, `正在导入 ${importing.done}/${importing.total}…`) : null,
          ) : null,
          h('div', { [S]: 'editor-grid' },
            h(Field, { label: '名称' },
              h(Input, { 'aria-label': '名称', required: true, maxLength: 80, value: draft.title, onChange: event => patch({ title: event.target.value }) })),
            h(Field, { label: '作用范围' },
              h(Select, {
                value: draft.projectId, options: scopeOptions, searchable: true, ariaLabel: '作用范围',
                onChange: value => patch({ projectId: value, projectDefault: false }),
              })),
          ),
          h(Field, { label: '正文', hint: '支持 Markdown。保存后在剪辑对话按 / 选用。' },
            h(Textarea, {
              'aria-label': '正文预览与编辑', required: true, maxLength: 16_000, rows: 8,
              value: draft.body, onChange: event => patch({ body: event.target.value }),
            })),
          h('div', { [S]: 'check-row' },
            h(Switch, { checked: draft.enabled, label: '启用此条目', onChange: value => patch({ enabled: value }) }),
            h('span', null, '启用此条目'),
          ),
          draft.kind === 'prompt' && draft.projectId ? h('label', { [S]: 'check-row' },
            h('input', { type: 'checkbox', checked: draft.projectDefault, onChange: event => patch({ projectDefault: event.target.checked }) }),
            h('span', null, '设为该项目默认提示（仅启用时从下一轮生效）'),
          ) : null,
        ),
        h('div', { [S]: 'editor-actions' },
          h(Btn, { onClick: () => setDraft(null) }, '取消'),
          h(Btn, { type: 'submit', variant: 'primary', disabled: busy || !draft.title.trim() || !draft.body.trim() }, busy ? '保存中…' : '保存'),
        ),
      ) : null,
    );
  };
}
