import assert from 'node:assert/strict';
import test from 'node:test';
import { createBatchService } from '../src/batch/service.mjs';

const projectId = 'proj123';
const film = () => ({
  stage: { w: 1080, h: 1920 },
  tracks: [{ clips: [{ id: 'c1', src: 'assets/talk.mp4', at: 0, dur: 4 }] }],
});

function fakeStore() {
  const rows = new Map();
  const saves = [];
  return {
    rows,
    saves,
    async create(doc) {
      if (rows.has(doc.batchId)) throw Object.assign(new Error('exists'), { code: 'BATCH_STORE_EXISTS' });
      rows.set(doc.batchId, doc);
      return doc;
    },
    async save(doc, { expectedRevision }) {
      const current = rows.get(doc.batchId);
      if (!current) throw Object.assign(new Error('missing'), { code: 'BATCH_STORE_MISSING' });
      if (current.revision !== expectedRevision) throw Object.assign(new Error('conflict'), { code: 'BATCH_REVISION_CONFLICT' });
      rows.set(doc.batchId, doc);
      saves.push(doc);
      return doc;
    },
    get: batchId => rows.get(batchId),
    listAll: () => [...rows.values()],
    close: async () => {},
  };
}

function fakeStudio({ parts = true, filmValue = film() } = {}) {
  const calls = [];
  return {
    calls,
    async verifyProject(id) {
      if (id !== projectId) throw Object.assign(new Error('Project unavailable'), { code: 'STUDIO_PROJECT' });
      return { projectId: id, path: 'D:/films/demo' };
    },
    async readFilm() { return { rev: 'abcdef1234567890', value: filmValue }; },
    async createPart(id, { name, film: value }) {
      calls.push({ kind: 'createPart', id, name, film: value });
      if (!parts) throw Object.assign(new Error('part refused'), { code: 'BATCH_PART_UNOPENED' });
      return { folder: `parts/${name}` };
    },
    async openPart(id, folder) {
      calls.push({ kind: 'openPart', id, folder });
      return { projectId: `part-${folder.split('/').pop()}`, path: `D:/films/demo/${folder}` };
    },
  };
}

function fakeSubagents({ preset = true } = {}) {
  const started = [];
  return {
    started,
    capacityOf: () => ({ running: 0, limit: 8 }),
    listDescendants: async root => started.map((_, i) => ({ kind: 'child', id: `child-${i+1}`, parentId: root, mode: 'continuable' })),
    getProvider: () => ({ name: 'spawn', capabilities: { agentPreset: preset }, inheritsParentContext: false }),
    async startActivation(spec) {
      started.push(spec);
      return { childId: `child-${started.length}`, name: spec.name, messageId: `msg-${started.length}` };
    },
    async sendMessage() { return 'msg'; },
  };
}

const works = () => [
  { workId: 'work-a', title: '影片 A', prompt: '用纪实风格' },
  { workId: 'work-b', title: '影片 B' },
];

async function setup({ studio = fakeStudio(), subagents = fakeSubagents(), parent = { id: 'session-1' } } = {}) {
  const store = fakeStore();
  const service = createBatchService({ store, studio, subagents, resolveAgent: () => parent, bindChild: async () => {}, verifyWriteIsolation: () => true, now: () => 1000 });
  return { store, service, studio, subagents };
}

test('one request becomes its works: a part film each, a child each, one record', async () => {
  const { store, service, studio, subagents } = await setup();
  const { view } = await service.startBatch({ batchId: 'batch-abc123', projectId, sourceSessionId: 'session-1', works: works() });
  assert.deepEqual(view.works.map(work => work.state), ['making', 'making']);
  assert.deepEqual(view.works.map(work => work.workId), ['work-a', 'work-b']);

  const doc = store.get('batch-abc123');
  assert.deepEqual(store.saves.slice(0, 7).map(d => d.works[0].checkpoint), ['creating_part', 'opening_part', 'work_created', 'starting_child', 'child_started', 'chat_bound', 'making']);
  assert.equal(doc.works[0].workProjectId, 'part-work-a');
  assert.equal(doc.works[0].childId, 'child-1');
  assert.equal(doc.works[1].childId, 'child-2');

  const created = studio.calls.filter(call => call.kind === 'createPart');
  assert.deepEqual(created.map(call => call.name), ['work-a', 'work-b']);
  assert.equal(created[0].film.tracks[0].clips[0].src, '../../assets/talk.mp4', 'the part names files from the outer project');
  assert.deepEqual(studio.calls.filter(call => call.kind === 'openPart').map(call => call.folder), ['parts/work-a', 'parts/work-b']);

  assert.equal(subagents.started.length, 2);
  assert.equal(subagents.started[0].cwd, 'D:/films/demo/parts/work-a');
  assert.equal(subagents.started[0].agentPreset, 'openfilm-video-editing');
  assert.equal(subagents.started[0].delivery, 'parent');
  assert.match(subagents.started[0].prompt[0].text, /影片 A/);
  assert.match(subagents.started[0].prompt[0].text, /用纪实风格/);
  assert.match(subagents.started[0].prompt[0].text, /不要修改同项目里的其他影片/);
});

test('A21: unproven isolation serializes writes even when provider has spare capacity', async () => {
  const store = fakeStore();
  const subagents = fakeSubagents();
  const service = createBatchService({ store, studio: fakeStudio(), subagents, bindChild: async () => {} });
  const { doc } = await service.startBatch({ batchId: 'batch-serial', projectId, parent: { id: 'root' }, works: works() });
  assert.deepEqual(doc.works.map(w => w.state), ['making', 'queued']);
  assert.equal(subagents.started.length, 1);
  await service.close();
});

test('with no usable subagent provider nothing is created and no record is left behind', async () => {
  const { store, service } = await setup({ subagents: fakeSubagents({ preset: false }) });
  await assert.rejects(
    service.startBatch({ batchId: 'batch-abc123', projectId, works: works() }),
    error => error.code === 'SUBAGENT_PRESET_UNSUPPORTED',
  );
  assert.equal(store.rows.size, 0, 'a batch that cannot run must not be recorded');
  const described = service.describe();
  assert.equal(described.ok, false);
  assert.match(described.reason, /单条剪辑不受影响/);
});

test('a project with no film is refused before anything is created', async () => {
  const studio = fakeStudio({ filmValue: { stage: { w: 1, h: 1 }, tracks: [] } });
  const { store, service } = await setup({ studio });
  await assert.rejects(service.startBatch({ batchId: 'batch-abc123', projectId, works: works() }), error => error.code === 'BATCH_NO_TEMPLATE');
  assert.equal(store.rows.size, 0);
});

test('one work failing does not stop the others, and says why', async () => {
  const studio = fakeStudio({ parts: false });
  const { store, service, subagents } = await setup({ studio });
  const { view } = await service.startBatch({ batchId: 'batch-abc123', projectId, works: works() });
  assert.deepEqual(view.works.map(work => work.state), ['needsAttention', 'needsAttention']);
  assert.equal(view.works[0].lastError.code, 'BATCH_PART_UNOPENED');
  assert.equal(subagents.started.length, 0, 'no child is started for a work whose film was never made');
  assert.ok(store.get('batch-abc123').works.every(w => w.checkpoint === 'needs_verification'));
});

test('a work whose parent conversation is gone is recorded as needing attention', async () => {
  const store = fakeStore();
  const service = createBatchService({
    store, studio: fakeStudio(), subagents: fakeSubagents(), resolveAgent: () => undefined, now: () => 1000,
  });
  const { view } = await service.startBatch({ batchId: 'batch-abc123', projectId, sourceSessionId: 'gone', works: [{ workId: 'work-a', title: 'A' }] });
  assert.equal(view.works[0].state, 'needsAttention');
  assert.equal(view.works[0].lastError.code, 'BATCH_NO_PARENT');
});

test('the panel view hides the bindings, and the binding keeps them for opening', async () => {
  const { service } = await setup();
  await service.startBatch({ batchId: 'batch-abc123', projectId, works: works() });
  const view = service.read('batch-abc123');
  assert.equal(JSON.stringify(view).includes('part-work-a'), false);
  assert.deepEqual(service.binding('batch-abc123', 'work-a'), {
    workId: 'work-a', workProjectId: 'part-work-a', childId: 'child-1', conversation: 'work-work-a', state: 'making', draftRev: undefined,
  });
  assert.throws(() => service.binding('batch-abc123', 'work-z'), error => error.code === 'BATCH_WORK_NOT_FOUND');
  assert.throws(() => service.read('batch-nope'), error => error.code === 'BATCH_NOT_FOUND');
});

test('opening a batch work honors its own stored part and never creates another', async () => {
  const { service, studio, subagents } = await setup();
  await service.startBatch({ batchId: 'batch-abc123', projectId, sourceSessionId: 'session-1', works: works() });
  const first = await service.open('batch-abc123', 'work-a');
  const second = await service.open('batch-abc123', 'work-b');
  assert.equal(first.conversation, 'work-work-a');
  assert.equal(second.conversation, 'work-work-b');
  assert.equal(studio.calls.filter(call => call.kind === 'createPart').length, 2);
  assert.equal(subagents.started.length, 2);
});

test('activation results settle exact works without claiming delivery', async () => {
  const subagents = fakeSubagents();
  const original = subagents.startActivation;
  const finish = [];
  subagents.startActivation = async spec => ({ ...await original(spec), result: new Promise(resolve => finish.push(resolve)) });
  const { store, service } = await setup({ subagents });
  const id = 'batch-result-1';
  await service.startBatch({ batchId: id, projectId, works: works() });
  finish[1]({ stopReason: 'error' });
  finish[0]({ stopReason: 'completed' });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(store.get(id).works.map(work => work.state), ['checking', 'needsAttention']);
  assert.equal(store.get(id).works[1].lastError.code, 'BATCH_CHILD_FAILED');
});

test('each work binds its child session to its own project conversation', async () => {
  const store = fakeStore();
  const bound = [];
  const service = createBatchService({
    store,
    studio: fakeStudio(),
    subagents: fakeSubagents(),
    resolveAgent: () => ({ id: 'session-1' }),
    verifyWriteIsolation: () => true,
    now: () => 1000,
    bindChild: async input => { bound.push(input); },
  });
  await service.startBatch({ batchId: 'batch-abc123', projectId, sourceSessionId: 'session-1', works: works() });

  assert.deepEqual(bound.map(item => item.projectId), ['part-work-a', 'part-work-b'], 'each work binds its own part project');
  assert.deepEqual(bound.map(item => item.conversation), ['work-work-a', 'work-work-b']);
  assert.deepEqual(bound.map(item => item.childId), ['child-1', 'child-2']);
  assert.deepEqual(bound.map(item => item.parentSessionId), ['session-1', 'session-1']);
  const doc = store.get('batch-abc123');
  assert.equal(doc.works[0].chatUnbound, undefined, 'a bound work has no unbound mark');
});

test('a chat binding that fails never loses the film it already started', async () => {
  const store = fakeStore();
  const service = createBatchService({
    store,
    studio: fakeStudio(),
    subagents: fakeSubagents(),
    resolveAgent: () => ({ id: 'session-1' }),
    now: () => 1000,
    bindChild: async () => { throw new Error('session store is read-only'); },
  });
  const { view } = await service.startBatch({ batchId: 'batch-abc123', projectId, sourceSessionId: 'session-1', works: [{ workId: 'work-a', title: 'A' }] });
  assert.equal(view.works[0].state, 'needsAttention', 'unbound child cannot edit');
  const doc = store.get('batch-abc123');
  assert.equal(doc.works[0].chatUnbound, true, 'the record says its chat did not attach');
  assert.equal(doc.works[0].childId, 'child-1');
});
