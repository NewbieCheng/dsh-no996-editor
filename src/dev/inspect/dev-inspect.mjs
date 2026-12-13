/**
 * Dev-only element inspection metadata registry.
 * Excluded from production .tgz packages by package.json `!src/dev/**`.
 */

const SOURCE_MAP = new Map([
  ['workbench.root', { file: 'src/client/workbench/NativeWorkbench.mjs', component: 'NativeWorkbench' }],
  ['projects.tree', { file: 'src/client/projects/ProjectTree.mjs', component: 'ProjectTree' }],
  ['preview.stage', { file: 'src/client/preview/PreviewSurface.mjs', component: 'PreviewSurface' }],
  ['timeline.editor', { file: 'src/client/timeline/TimelineView.mjs', component: 'TimelineView' }],
  ['right.panel', { file: 'src/client/conversation/RightStudioPanel.mjs', component: 'RightStudioPanel' }],
]);

export function resolveSourceLocation(elementId) {
  return SOURCE_MAP.get(elementId) ?? null;
}

export function formatDevHandoff({ elementId, state = '', request = '' }) {
  const loc = resolveSourceLocation(elementId);
  return [
    `目标：编辑器 UI；所有者：no996；仓库：dsh-no996-editor`,
    `元素：${elementId}；状态：${state || '默认'}`,
    `源码：${loc ? `${loc.file}；组件：${loc.component}` : '未登记'}`,
    `修改要求（另行填写）：${request || '待补充'}`,
  ].join('\n');
}
