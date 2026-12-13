import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TICKS_PER_SECOND } from '../../../src/contracts/schema.mjs';

/**
 * Deterministic P0 test fixture:
 * - Two projects P & Q with identical display name "品牌宣传片" but distinct paths
 * - Project P has Work A & Work B; Work A has branches "main" and "fast-cut"
 * - Mock DSH Host services (connection, sessionController, agentTeams, subagents, modelController)
 */
export function createNativeFixtureRoot() {
  const root = mkdtempSync(join(tmpdir(), 'no996-native-fixture-'));
  const storageRoot = join(root, 'host-storage');
  const projectPDir = join(root, 'projects', 'project-p');
  const projectQDir = join(root, 'projects', 'project-q');
  mkdirSync(storageRoot, { recursive: true });
  mkdirSync(join(projectPDir, 'assets'), { recursive: true });
  mkdirSync(join(projectQDir, 'assets'), { recursive: true });
  writeFileSync(join(projectPDir, 'assets', 'intro.txt'), 'mock-video-asset-p', 'utf8');
  writeFileSync(join(projectQDir, 'assets', 'intro.txt'), 'mock-video-asset-q', 'utf8');

  return {
    root,
    storageRoot,
    projectPDir,
    projectQDir,
    sameName: '品牌宣传片',
    fpsStandard: [30, 1],
    fpsNtsc: [30000, 1001],
    ticksPerSecond: TICKS_PER_SECOND,
    cleanup() {
      rmSync(root, { recursive: true, force: true });
    },
  };
}

export function createConflictEditPair(baseRevision) {
  return {
    userEdit: {
      opId: 'op-user-title-1',
      baseRevision,
      ops: [{
        type: 'setSubtitle',
        subtitle: { id: 'sub-title', trackId: 'sub1', at: 0, duration: 240000, text: '用户修改的主标题' },
      }],
    },
    agentConflictEdit: {
      opId: 'op-agent-title-1',
      baseRevision,
      ops: [{
        type: 'setSubtitle',
        subtitle: { id: 'sub-title', trackId: 'sub1', at: 0, duration: 240000, text: 'Agent 修改的同标题' },
      }],
    },
    agentDisjointEdit: {
      opId: 'op-agent-audio-1',
      baseRevision,
      ops: [{
        type: 'insertClip',
        trackId: 'a1',
        clip: { id: 'clip-bgm-1', assetId: 'bgm-calm', kind: 'audio', at: 0, in: 0, duration: 480000, volume: 0.6 },
      }],
    },
  };
}

export function createMockDshServices({ rootSessionId = 'sess-root-1', childSessionId = 'sess-child-1' } = {}) {
  const sessions = new Map([
    [rootSessionId, { sessionId: rootSessionId, cwd: '', origin: 'user', running: false, updatedAt: Date.now(), projections: { values: { title: '总导演对话' } } }],
    [childSessionId, { sessionId: childSessionId, cwd: '', origin: 'subagent', parentSessionId: rootSessionId, running: false, updatedAt: Date.now(), projections: { values: { title: '动效师任务' } } }],
  ]);

  let teamEnabled = false;
  const tasks = new Map();
  let nextTaskSeq = 1;
  const activeDispatches = new Map();

  const agentTeams = {
    isEnabled(callerSessionId) {
      return Boolean(teamEnabled && callerSessionId === rootSessionId);
    },
    setEnabled(callerSessionId, enabled) {
      if (callerSessionId !== rootSessionId) {
        const err = new Error('Only live root session can toggle team mode');
        err.code = 'TEAM_ROOT_REQUIRED';
        throw err;
      }
      teamEnabled = Boolean(enabled);
      return { enabled: teamEnabled };
    },
    createTask({ leadSessionId, title, description, blockedBy = [], writeScopes = [] }) {
      const id = `task-${nextTaskSeq++}`;
      const row = {
        id,
        leadSessionId,
        title,
        description: description ?? '',
        status: 'open',
        owner: null,
        revision: 1,
        blockedBy: [...blockedBy],
        writeScopes: [...writeScopes],
        deleted: false,
      };
      tasks.set(`${leadSessionId}:${id}`, row);
      return { ...row };
    },
    getTask({ leadSessionId, taskId }) {
      const row = tasks.get(`${leadSessionId}:${taskId}`);
      return row ? { ...row } : null;
    },
    listTasks({ leadSessionId }) {
      return [...tasks.values()].filter(t => t.leadSessionId === leadSessionId && !t.deleted).map(t => ({ ...t }));
    },
    updateTask({ leadSessionId, taskId, expectedRevision, patch }) {
      const key = `${leadSessionId}:${taskId}`;
      const row = tasks.get(key);
      if (!row || row.deleted) {
        const err = new Error('Task not found');
        err.code = 'NOT_FOUND';
        throw err;
      }
      if (row.revision !== expectedRevision) {
        const err = new Error(`Revision conflict: expected ${expectedRevision}, actual ${row.revision}`);
        err.code = 'CONFLICT';
        err.actualRevision = row.revision;
        throw err;
      }
      Object.assign(row, patch, { revision: row.revision + 1 });
      return { ...row };
    },
  };

  const subagents = {
    capacityOf() {
      return { maxConcurrent: 3, active: activeDispatches.size, available: Math.max(0, 3 - activeDispatches.size) };
    },
    getProvider(name) {
      if (name !== 'spawn') return null;
      return { name: 'spawn', inheritsParentContext: false, capabilities: { agentPreset: true } };
    },
    startActivation({ label, prompt, parent }) {
      const id = `sub-${Math.random().toString(36).slice(2, 8)}`;
      let aborted = false;
      activeDispatches.set(id, { id, label, prompt, parent, aborted: false });
      return {
        childId: id,
        name: label || 'worker',
        dispose() {
          aborted = true;
          const entry = activeDispatches.get(id);
          if (entry) entry.aborted = aborted;
        },
      };
    },
    listDescendants(parentId) {
      return [...activeDispatches.values()].filter(d => d.parent === parentId);
    },
  };

  const sessionController = {
    async list() {
      return { items: [...sessions.values()] };
    },
    async state({ sessionId }) {
      const s = sessions.get(sessionId);
      return { running: Boolean(s?.running), queue: [], pendingInput: [] };
    },
    async create({ cwd, title }) {
      const id = `sess-${Math.random().toString(36).slice(2, 8)}`;
      sessions.set(id, { sessionId: id, cwd: cwd || '', origin: 'user', running: false, updatedAt: Date.now(), projections: { values: { title: title || '新导演对话' } } });
      return { sessionId: id };
    },
  };

  const modelController = {
    catalog() {
      return [
        { id: 'deepseek-chat', label: 'DeepSeek Chat', available: true },
        { id: 'no996-auto', label: 'No996 Auto', available: true },
      ];
    },
  };

  const desktopPeer = { id: 'peer-desktop-1', principal: { kind: 'owner' }, interactions: 'answer' };
  const apiPeer = { id: 'peer-api-1', principal: { kind: 'owner' }, interactions: 'none' };

  const connection = {
    browserPeer: desktopPeer,
    admit({ headers } = {}) {
      const auth = headers?.['x-mock-peer'];
      if (auth === 'none') return { rejection: 401 };
      if (auth === 'api') return { peer: apiPeer };
      return { peer: desktopPeer };
    },
  };

  return {
    rootSessionId,
    childSessionId,
    desktopPeer,
    apiPeer,
    agentTeams,
    subagents,
    sessionController,
    modelController,
    connection,
    duplicateEvents: [
      { eventId: 'evt-1', streamId: 'stream-1', seq: 1, correlationId: 'corr-1', kind: 'candidate.created', resourceId: 'cand-1', payload: { ok: true } },
      { eventId: 'evt-1', streamId: 'stream-1', seq: 1, correlationId: 'corr-1', kind: 'candidate.created', resourceId: 'cand-1', payload: { ok: true } },
      { eventId: 'evt-2', streamId: 'stream-1', seq: 2, correlationId: 'corr-1', kind: 'export.done', resourceId: 'exp-1', payload: { ok: true } },
    ],
  };
}

/**
 * Enforces DSH 0.3.0-rc.1 real tool registration contract:
 * tool must declare plain JSON Schema `parameters` and `output: { schema, render }`.
 */
export function assertRealDshToolContract(tool) {
  if (!tool || typeof tool !== 'object' || typeof tool.name !== 'string' || !tool.name) {
    throw new Error('Tool must have a non-empty string name');
  }
  if (!tool.parameters || typeof tool.parameters !== 'object' || tool.parameters._def || tool.parameters.type !== 'object') {
    throw new Error(`tool "${tool.name}" must declare plain JSON Schema parameters (type: "object")`);
  }
  if (!tool.output || typeof tool.output !== 'object' || !tool.output.schema || typeof tool.output.render !== 'function') {
    throw new Error(`tool "${tool.name}" must declare output { schema, render, presentationMeta? }`);
  }
  if (typeof tool.execute !== 'function') {
    throw new Error(`tool "${tool.name}" must declare execute()`);
  }
}

/**
 * Simulates DSH 0.3.0-rc.1 strict Cordis Proxy: accessing any property on `ctx`
 * that is not in `declaredInject` (or built-in `get`/`effect`/`logger`) throws
 * `cannot get property "<prop>" without inject`, even under optional chaining `?.`.
 */
export function createStrictCordisContext(services = {}, declaredInject = []) {
  const allowed = new Set([...declaredInject, 'get', 'effect', 'logger']);
  const target = {
    get(name) {
      return services[name] ?? null;
    },
    effect(fn) {
      return typeof fn === 'function' ? fn() : () => {};
    },
    logger: { debug() {}, info() {}, warn() {}, error() {} },
    ...services,
  };
  return new Proxy(target, {
    get(obj, prop) {
      if (typeof prop === 'symbol') return obj[prop];
      if (!allowed.has(prop)) {
        throw new Error(`cannot get property "${String(prop)}" without inject`);
      }
      return obj[prop];
    },
  });
}
