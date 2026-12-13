export function createProjectTree(React) {
  const h = React.createElement;
  const { useState } = React;

  return function ProjectTree({
    projects = [],
    activeTarget,
    filter,
    query,
    onFilterChange,
    onQueryChange,
    onSelectTarget,
    onCreateProject,
    onCreateWork,
    onCreateBranch,
    onToggleFavorite,
    onToggleArchive,
  }) {
    const [newName, setNewName] = useState('');
    const [creating, setCreating] = useState(false);

    const handleCreate = async (e) => {
      e.preventDefault();
      if (!newName.trim() || creating) return;
      setCreating(true);
      try {
        await onCreateProject(newName.trim());
        setNewName('');
      } finally {
        setCreating(false);
      }
    };

    const filters = [
      { id: 'all', label: '全部' },
      { id: 'recent', label: '最近' },
      { id: 'favorite', label: '收藏' },
      { id: 'archived', label: '已归档' },
    ];

    return h('div', { className: 'no996-ns-scroll', 'data-no996-source': 'projects.tree' },
      h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 } },
        h('strong', null, '剪辑区'),
        h('span', { className: 'no996-ns-badge' }, `${projects.length} 项目`),
      ),
      h('input', {
        className: 'no996-ns-input',
        placeholder: '搜索项目或作品…',
        value: query,
        onChange: (e) => onQueryChange(e.target.value),
        style: { marginBottom: 8 },
      }),
      h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 } },
        filters.map(f => h('button', {
          key: f.id,
          type: 'button',
          className: `no996-ns-tab${filter === f.id ? ' active' : ''}`,
          onClick: () => onFilterChange(f.id),
        }, f.label)),
      ),
      h('form', { onSubmit: handleCreate, style: { display: 'flex', gap: 6, marginBottom: 12 } },
        h('input', {
          className: 'no996-ns-input',
          placeholder: '新建项目名称…',
          value: newName,
          onChange: (e) => setNewName(e.target.value),
        }),
        h('button', { type: 'submit', className: 'no996-ns-btn primary', disabled: creating || !newName.trim() }, '+ 新建'),
      ),
      projects.length === 0
        ? h('div', { style: { opacity: 0.65, fontSize: 12, padding: '12px 4px' } }, '暂无匹配项目，请先新建一个项目开始创作。')
        : projects.map(proj => h('div', {
          key: proj.projectId,
          className: `no996-ns-card${activeTarget?.projectId === proj.projectId ? ' active' : ''}`,
        },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 } },
            h('span', { style: { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: proj.rootDir }, proj.name),
            h('div', { style: { display: 'flex', gap: 4 } },
              h('button', {
                type: 'button',
                className: 'no996-ns-btn',
                title: proj.favorite ? '取消收藏' : '收藏',
                onClick: () => onToggleFavorite(proj.projectId, !proj.favorite),
              }, proj.favorite ? '★' : '☆'),
              h('button', {
                type: 'button',
                className: 'no996-ns-btn',
                title: proj.archived ? '恢复视图' : '归档视图',
                onClick: () => onToggleArchive(proj.projectId, !proj.archived),
              }, proj.archived ? '还原' : '归档'),
            ),
          ),
          (proj.works || []).map(work => {
            const isWorkActive = activeTarget?.projectId === proj.projectId && activeTarget?.workId === work.workId;
            const branches = work.branches || ['main'];
            return h('div', { key: work.workId, style: { marginLeft: 6, marginBottom: 6 } },
              h('div', {
                style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: '3px 4px', borderRadius: 4, background: isWorkActive ? 'rgba(59,130,246,0.16)' : 'transparent' },
                onClick: () => onSelectTarget({ projectId: proj.projectId, workId: work.workId, branchId: work.defaultBranch || 'main' }),
              },
                h('span', null, `🎬 ${work.title}`),
                h('button', {
                  type: 'button',
                  className: 'no996-ns-btn',
                  style: { padding: '1px 6px', fontSize: 11 },
                  onClick: (e) => {
                    e.stopPropagation();
                    const bName = `cut-${branches.length}`;
                    onCreateBranch(proj.projectId, work.workId, bName);
                  },
                }, '+ 分支'),
              ),
              h('div', { style: { display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4, marginLeft: 10 } },
                branches.map(b => h('button', {
                  key: b,
                  type: 'button',
                  className: `no996-ns-tab${isWorkActive && activeTarget?.branchId === b ? ' active' : ''}`,
                  style: { padding: '2px 6px', fontSize: 11 },
                  onClick: () => onSelectTarget({ projectId: proj.projectId, workId: work.workId, branchId: b }),
                }, b)),
              ),
            );
          }),
          h('button', {
            type: 'button',
            className: 'no996-ns-btn',
            style: { width: '100%', justifyContent: 'center', marginTop: 4 },
            onClick: () => onCreateWork(proj.projectId, `作品 ${(proj.works || []).length + 1}`),
          }, '+ 新建作品'),
        )),
    );
  };
}
