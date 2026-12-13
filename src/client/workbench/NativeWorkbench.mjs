import { LAYOUT_PRESETS, createEditorRegistry, createLayoutState } from '../../creative/editor-registry.mjs';
import { TICKS_PER_SECOND } from '../../domain/edit/edit-engine.mjs';
import { createNativeApiClient } from './api-client.mjs';
import { installNativeStudioStyles } from './styles.mjs';
import { createProjectTree } from '../projects/ProjectTree.mjs';
import { createPreviewSurface } from '../preview/PreviewSurface.mjs';
import { createTimelineView } from '../timeline/TimelineView.mjs';
import { createRightStudioPanel } from '../conversation/RightStudioPanel.mjs';

export function createNativeWorkbench(React, { layoutService, openDiagnostics } = {}) {
  const h = React.createElement;
  const { useEffect, useMemo, useRef, useState } = React;

  const ProjectTree = createProjectTree(React);
  const PreviewSurface = createPreviewSurface(React);
  const TimelineView = createTimelineView(React);
  const RightStudioPanel = createRightStudioPanel(React);

  return function NativeWorkbench() {
    const api = useMemo(() => createNativeApiClient(), []);
    const registry = useMemo(() => {
      const reg = createEditorRegistry();
      reg.register({ id: 'no996.timeline', title: '时间轴剪辑', group: '创作', accepts: ['timeline'], load: () => TimelineView });
      reg.register({ id: 'no996.library', title: '离线素材库', group: '创作', accepts: ['library'], load: () => null });
      reg.register({ id: 'no996.versions', title: '版本历史', group: '管理', accepts: ['revision'], load: () => null });
      return reg;
    }, []);

    const [layoutState, setLayoutState] = useState(() => createLayoutState());
    const [projects, setProjects] = useState([]);
    const [filter, setFilter] = useState('all');
    const [query, setQuery] = useState('');
    const [activeTarget, setActiveTarget] = useState(null);
    const [snapshot, setSnapshot] = useState(null);
    const [revisions, setRevisions] = useState([]);
    const [candidates, setCandidates] = useState([]);
    const [workMode, setWorkMode] = useState('auto');
    const [mediaCaps, setMediaCaps] = useState(null);
    const [models, setModels] = useState([]);
    const [libraryItems, setLibraryItems] = useState([]);
    const [sessions, setSessions] = useState([]);
    const [teamBoard, setTeamBoard] = useState(null);
    const [exportJob, setExportJob] = useState(null);
    const [frame, setFrame] = useState(null);
    const [playheadTicks, setPlayheadTicks] = useState(0);
    const [playing, setPlaying] = useState(false);
    const [errorMsg, setErrorMsg] = useState('');
    const [showCatalog, setShowCatalog] = useState(false);
    const [catalogQuery, setCatalogQuery] = useState('');
    const [undoStack, setUndoStack] = useState([]);
    const [redoStack, setRedoStack] = useState([]);

    const previewAbortRef = useRef(null);

    useEffect(() => installNativeStudioStyles(), []);

    const loadBootstrap = async (f = filter, q = query) => {
      try {
        const data = await api.bootstrap(f, q);
        setProjects(data.projects || []);
        setMediaCaps(data.media || null);
        setModels(data.models || []);
        setErrorMsg('');
        if (!activeTarget && data.projects?.length && data.projects[0].works?.length) {
          const p = data.projects[0];
          const w = p.works[0];
          setActiveTarget({ projectId: p.projectId, workId: w.workId, branchId: w.defaultBranch || 'main' });
        }
      } catch (err) {
        setErrorMsg(err.message);
      }
    };

    useEffect(() => {
      void loadBootstrap(filter, query);
      void api.listLibrary('', '').then(d => setLibraryItems(d.items || [])).catch(() => {});
    }, [filter, query]);

    const refreshTarget = async (target = activeTarget) => {
      if (!target) return;
      try {
        const [snapRes, sessRes] = await Promise.all([
          api.getSnapshot(target.projectId, target.workId, target.branchId),
          api.listSessions(target.projectId, target.workId),
        ]);
        setSnapshot(snapRes.snapshot);
        setRevisions(snapRes.revisions || []);
        setCandidates(snapRes.candidates || []);
        setWorkMode(snapRes.workMode || 'auto');
        setSessions(sessRes.sessions || []);
        const rootSess = (sessRes.sessions || []).find(s => s.address?.kind !== 'child') ?? sessRes.sessions?.[0];
        if (rootSess) {
          const tb = await api.getTeamBoard(rootSess.sessionKey).catch(() => null);
          setTeamBoard(tb);
        } else {
          setTeamBoard(null);
        }
        setErrorMsg('');
      } catch (err) {
        setErrorMsg(err.message);
      }
    };

    useEffect(() => {
      void refreshTarget(activeTarget);
    }, [activeTarget?.projectId, activeTarget?.workId, activeTarget?.branchId]);

    useEffect(() => {
      if (!activeTarget || !snapshot) return;
      if (previewAbortRef.current) previewAbortRef.current.abort();
      const ac = new AbortController();
      previewAbortRef.current = ac;
      api.previewFrame(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, playheadTicks, ac.signal)
        .then(res => { if (!ac.signal.aborted) setFrame(res.frame); })
        .catch(() => {});
      return () => ac.abort();
    }, [activeTarget?.projectId, activeTarget?.workId, activeTarget?.branchId, snapshot?.revision, playheadTicks]);

    useEffect(() => {
      if (!playing) return undefined;
      const timer = setInterval(() => {
        setPlayheadTicks(t => (t + Math.round(TICKS_PER_SECOND / 10)) % (TICKS_PER_SECOND * 15));
      }, 100);
      return () => clearInterval(timer);
    }, [playing]);

    useEffect(() => {
      if (!exportJob || exportJob.status !== 'running') return undefined;
      const timer = setInterval(async () => {
        try {
          const res = await api.getExportStatus(exportJob.jobId);
          setExportJob(res.job);
        } catch { /* ignore */ }
      }, 800);
      return () => clearInterval(timer);
    }, [exportJob?.jobId, exportJob?.status]);

    const handleApplyOps = async (ops, summary) => {
      if (!activeTarget || !snapshot) return;
      try {
        const prevRev = snapshot.revision;
        const res = await api.applyEdit(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, {
          baseRevision: prevRev,
          opId: `op-${Date.now().toString(36)}`,
          ops,
          summary,
        });
        setUndoStack(s => [...s, prevRev]);
        setRedoStack([]);
        await refreshTarget(activeTarget);
        setErrorMsg('');
        return res;
      } catch (err) {
        setErrorMsg(err.message);
      }
    };

    const handleUndo = async () => {
      if (!activeTarget || !snapshot || undoStack.length === 0) return;
      const prevRev = undoStack[undoStack.length - 1];
      setRedoStack(s => [...s, snapshot.revision]);
      setUndoStack(s => s.slice(0, -1));
      await api.restoreRevision(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, prevRev);
      await refreshTarget(activeTarget);
    };

    const handleRedo = async () => {
      if (!activeTarget || !snapshot || redoStack.length === 0) return;
      const nextRev = redoStack[redoStack.length - 1];
      setUndoStack(s => [...s, snapshot.revision]);
      setRedoStack(s => s.slice(0, -1));
      await api.restoreRevision(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, nextRev);
      await refreshTarget(activeTarget);
    };

    const handleBindAndOpenNative = async (draftToken, title) => {
      if (!activeTarget) return;
      try {
        const created = await api.bindNewSession(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, draftToken, title);
        await refreshTarget(activeTarget);
        if (created?.sessionId) {
          layoutService?.selectSession?.(created.sessionId);
          layoutService?.selectPanel?.('conversation');
        }
      } catch (err) {
        setErrorMsg(err.message);
      }
    };

    const handleOpenSession = (sessionId) => {
      layoutService?.selectSession?.(sessionId);
      layoutService?.selectPanel?.('conversation');
    };

    const applyPreset = (presetId) => {
      const p = LAYOUT_PRESETS[presetId] ?? LAYOUT_PRESETS.editing;
      setLayoutState(s => ({ ...s, preset: p.id, leftOpen: p.leftOpen, rightOpen: p.rightOpen, leftWidth: p.leftWidth, rightWidth: p.rightWidth }));
    };

    const openEditorTab = (ed) => {
      setLayoutState(s => {
        const exists = s.openTabs.some(t => t.id === ed.id);
        return {
          ...s,
          openTabs: exists ? s.openTabs : [...s.openTabs, { id: ed.id, title: ed.title }],
          activeTabId: ed.id,
        };
      });
      setShowCatalog(false);
    };

    return h('div', { className: 'no996-ns-root', 'data-no996-source': 'workbench.root' },
      h('div', { className: 'no996-ns-topbar' },
        h('div', { className: 'no996-ns-tabs' },
          layoutState.openTabs.map(tab => h('button', {
            key: tab.id,
            type: 'button',
            className: `no996-ns-tab${layoutState.activeTabId === tab.id ? ' active' : ''}`,
            onClick: () => setLayoutState(s => ({ ...s, activeTabId: tab.id })),
          }, tab.title)),
          h('button', {
            type: 'button',
            className: 'no996-ns-btn',
            title: '打开编辑器目录',
            onClick: () => setShowCatalog(v => !v),
          }, '+'),
        ),
        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
          Object.values(LAYOUT_PRESETS).map(p => h('button', {
            key: p.id,
            type: 'button',
            className: `no996-ns-tab${layoutState.preset === p.id ? ' active' : ''}`,
            onClick: () => applyPreset(p.id),
          }, p.label)),
          h('button', {
            type: 'button',
            className: 'no996-ns-btn',
            onClick: () => setLayoutState(s => ({ ...s, leftOpen: !s.leftOpen })),
          }, layoutState.leftOpen ? '隐藏左栏' : '显示左栏'),
          h('button', {
            type: 'button',
            className: 'no996-ns-btn',
            onClick: () => setLayoutState(s => ({ ...s, rightOpen: !s.rightOpen })),
          }, layoutState.rightOpen ? '隐藏右栏' : '显示右栏'),
          openDiagnostics
            ? h('button', { type: 'button', className: 'no996-ns-btn', onClick: openDiagnostics }, '诊断')
            : null,
        ),
      ),

      errorMsg
        ? h('div', { className: 'no996-ns-banner' }, `提示: ${errorMsg}`)
        : null,

      showCatalog
        ? h('div', { className: 'no996-ns-card', style: { margin: 8 } },
          h('input', {
            className: 'no996-ns-input',
            placeholder: '搜索编辑器或面板…',
            value: catalogQuery,
            onChange: (e) => setCatalogQuery(e.target.value),
            style: { marginBottom: 8 },
          }),
          h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap' } },
            registry.list({ query: catalogQuery }).map(ed => h('button', {
              key: ed.id,
              type: 'button',
              className: 'no996-ns-btn',
              onClick: () => openEditorTab(ed),
            }, `${ed.group} · ${ed.title}`)),
          ),
        )
        : null,

      h('div', { className: 'no996-ns-body' },
        layoutState.leftOpen && h('div', { className: 'no996-ns-left', style: { width: layoutState.leftWidth } },
          h(ProjectTree, {
            projects,
            activeTarget,
            filter,
            query,
            onFilterChange: setFilter,
            onQueryChange: setQuery,
            onSelectTarget: setActiveTarget,
            onCreateProject: async (name) => {
              const res = await api.createProject(name, '主作品');
              await loadBootstrap(filter, query);
              if (res.defaultWork) {
                setActiveTarget({ projectId: res.project.projectId, workId: res.defaultWork.workId, branchId: 'main' });
              }
            },
            onCreateWork: async (projectId, title) => {
              const res = await api.createWork(projectId, title);
              await loadBootstrap(filter, query);
              setActiveTarget({ projectId, workId: res.work.workId, branchId: 'main' });
            },
            onCreateBranch: async (projectId, workId, name) => {
              await api.createBranch(projectId, workId, name);
              await loadBootstrap(filter, query);
              setActiveTarget({ projectId, workId, branchId: name });
            },
            onToggleFavorite: async (projectId, favorite) => {
              await api.setProjectView(projectId, { favorite });
              await loadBootstrap(filter, query);
            },
            onToggleArchive: async (projectId, archived) => {
              await api.setProjectView(projectId, { archived });
              await loadBootstrap(filter, query);
            },
          }),
        ),

        h('div', { className: 'no996-ns-center' },
          layoutState.activeTabId === 'no996.timeline' && h(React.Fragment, null,
            h(PreviewSurface, {
              snapshot,
              frame,
              playheadTicks,
              playing,
              mediaCaps,
              onTogglePlay: () => setPlaying(p => !p),
              onSeek: setPlayheadTicks,
            }),
            h(TimelineView, {
              snapshot,
              playheadTicks,
              libraryItems,
              onApplyOps: handleApplyOps,
              onUndo: handleUndo,
              onRedo: handleRedo,
              canUndo: undoStack.length > 0,
              canRedo: redoStack.length > 0,
              onSeek: setPlayheadTicks,
            }),
          ),
          layoutState.activeTabId === 'no996.library' && h('div', { className: 'no996-ns-scroll' },
            h('h3', { style: { marginTop: 0 } }, `离线素材与转场库 (${libraryItems.length})`),
            libraryItems.map(item => h('div', { key: item.id, className: 'no996-ns-card' },
              h('strong', null, item.title),
              h('span', { className: 'no996-ns-badge', style: { marginLeft: 8 } }, `${item.category} · ${item.license}`),
            )),
          ),
          layoutState.activeTabId === 'no996.versions' && h('div', { className: 'no996-ns-scroll' },
            h('h3', { style: { marginTop: 0 } }, `不可变修订历史 (${revisions.length})`),
            revisions.map(rev => h('div', { key: rev.revision, className: 'no996-ns-card' },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
                h('strong', null, rev.summary || rev.revision),
                h('button', {
                  type: 'button',
                  className: 'no996-ns-btn',
                  disabled: snapshot?.revision === rev.revision,
                  onClick: async () => {
                    if (!activeTarget) return;
                    await api.restoreRevision(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, rev.revision);
                    await refreshTarget(activeTarget);
                  },
                }, snapshot?.revision === rev.revision ? '当前版本' : '恢复此版本'),
              ),
              h('div', { style: { fontSize: 11, opacity: 0.7 } }, `${rev.revision} · ${rev.author} · ${rev.createdAt}`),
            )),
          ),
        ),

        layoutState.rightOpen && h('div', { className: 'no996-ns-right', style: { width: layoutState.rightWidth } },
          h(RightStudioPanel, {
            activeTarget,
            workMode,
            sessions,
            candidates,
            teamBoard,
            exportJob,
            models,
            onWorkModeChange: async (mode) => {
              if (!activeTarget) return;
              const res = await api.setWorkMode(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, mode);
              setWorkMode(res.workMode);
            },
            onBindAndOpenNative: handleBindAndOpenNative,
            onOpenSession: handleOpenSession,
            onAcceptCandidate: async (cid) => {
              if (!activeTarget) return;
              await api.acceptCandidate(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, cid);
              await refreshTarget(activeTarget);
            },
            onRejectCandidate: async (cid) => {
              if (!activeTarget) return;
              await api.rejectCandidate(activeTarget.projectId, activeTarget.workId, activeTarget.branchId, cid);
              await refreshTarget(activeTarget);
            },
            onQueueExport: async () => {
              if (!activeTarget) return;
              const res = await api.queueExport(activeTarget.projectId, activeTarget.workId, activeTarget.branchId);
              setExportJob(res.job);
            },
            onCancelExport: async (jobId) => {
              const res = await api.cancelExport(jobId);
              setExportJob(res.job);
            },
            onConfigureTeam: async (leadId, enabled) => {
              const tb = await api.configureTeam(leadId, enabled);
              setTeamBoard(tb);
            },
            onCreateTeamTask: async (leadId, title) => {
              await api.createTeamTask(leadId, title, '');
              const tb = await api.getTeamBoard(leadId);
              setTeamBoard(tb);
            },
            onReconcileTeam: async (leadId) => {
              const tb = await api.reconcileTeam(leadId);
              setTeamBoard(tb);
            },
          }),
        ),
      ),
    );
  };
}
