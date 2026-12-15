import assert from 'node:assert/strict';
import test from 'node:test';
import { createBatchTool } from '../src/tools/batch-tool.mjs';

const agent = { sessionId: 'lead' };
const project = { projectId: 'proj123', sessionId: 'session-1', conversation: 'conv-1' };

function tool({ ok = true, startBatch, confirmStart = async () => true } = {}) {
  const calls = [];
  const service = async () => ({
    describe: () => (ok ? { ok: true } : { ok: false, code: 'SUBAGENT_PROVIDER_MISSING', reason: '这台 DSH 没有可用的本地子智能体，批量制片不可用；单条剪辑不受影响' }),
    async startBatch(input) {
      calls.push(input);
      if (startBatch) return startBatch(input);
      return { view: { batchId: input.batchId, works: input.works.map(work => ({ workId: work.workId, title: work.title, state: 'making' })) } };
    },
  });
  return {
    calls,
    spec: createBatchTool({
      isProjectAgent: who => who === agent,
      projectOf: who => (who === agent ? project : undefined),
      service,
      newBatchId: () => 'batch-fixed1',
      confirmStart,
    }),
  };
}

const exec = { agent };

test('the tool is only for a conversation bound to a project', async () => {
  const { spec } = tool();
  await assert.rejects(spec.execute({ action: 'plan', works: [{ title: 'A' }] }, { agent: { sessionId: 'other' } }), error => error.code === 'BATCH_TOOL_SCOPE');
  await assert.rejects(spec.execute({ action: 'plan', works: [{ title: 'A' }] }, {}), error => error.code === 'BATCH_TOOL_SCOPE');
  const unbound = createBatchTool({ isProjectAgent: () => true, projectOf: () => undefined, service: async () => ({}) });
  await assert.rejects(unbound.execute({ action: 'plan', works: [{ title: 'A' }] }, exec), error => error.code === 'BATCH_TOOL_SCOPE');
});

test('planning creates nothing and lists the分配', async () => {
  const { spec, calls } = tool();
  const planned = await spec.execute({
    action: 'plan',
    note: '三段口播各做一条',
    works: [{ title: '影片 A', prompt: '纪实' }, { title: '影片 B' }],
  }, exec);
  assert.match(planned.text, /尚未创建任何东西/);
  assert.match(planned.text, /1\. 影片 A — 纪实/);
  assert.match(planned.text, /2\. 影片 B/);
  assert.match(planned.text, /直接导出交付/);
  assert.equal(calls.length, 0, 'plan must not touch the producer');
});

test('starting hands the Host ids, instructions and a policy — never a path', async () => {
  const { spec, calls } = tool();
  const started = await spec.execute({
    action: 'start',
    works: [{ title: '影片 A', prompt: '纪实', styleRef: 'style-1' }, { title: '影片 B' }],
    deliveryPolicy: 'reviewFirst',
  }, exec);
  assert.equal(calls.length, 1);
  const [input] = calls;
  assert.equal(input.batchId, 'batch-fixed1');
  assert.equal(input.projectId, 'proj123');
  assert.equal(input.sourceSessionId, 'session-1');
  assert.equal(input.deliveryPolicy, 'reviewFirst');
  assert.equal(input.parent, agent, 'the child is created under the conversation that asked');
  assert.deepEqual(Object.keys(input).sort(), ['batchId', 'deliveryPolicy', 'parent', 'projectId', 'sourceConversation', 'sourceSessionId', 'works']);
  assert.match(started.text, /已开始这一批/);
  assert.match(started.text, /影片 A：制作中/);
  assert.match(started.text, /先给你看草稿/);
});

test('a declined live batch does not dispatch or change the project', async () => {
  let allow = false;
  let choices = 0;
  const { spec, calls } = tool({ confirmStart: async () => { choices++; return allow; } });
  const works = [{ title: 'A' }];
  await spec.execute({ action: 'plan', works }, exec);
  assert.equal(choices, 0);
  assert.match((await spec.execute({ action: 'start', works }, exec)).text, /未获得本批制作确认/);
  assert.equal(calls.length, 0);
  allow = true;
  await spec.execute({ action: 'start', works }, exec);
  assert.equal(calls.length, 1);
});

test('the default policy is the short automatic flow', async () => {
  const { spec, calls } = tool();
  await spec.execute({ action: 'start', works: [{ title: 'A' }] }, exec);
  assert.equal(calls[0].deliveryPolicy, 'autoDeliver');
});

test('a host without a usable subagent refuses the tool and says why', async () => {
  const { spec, calls } = tool({ ok: false });
  await assert.rejects(spec.execute({ action: 'start', works: [{ title: 'A' }] }, exec), error => {
    assert.equal(error.code, 'SUBAGENT_PROVIDER_MISSING');
    assert.match(error.message, /单条剪辑不受影响/);
    return true;
  });
  assert.equal(calls.length, 0);
});

test('works are validated and given stable ids before anything is created', async () => {
  const { spec, calls } = tool();
  await assert.rejects(spec.execute({ action: 'start', works: [] }, exec), error => error.code === 'BATCH_TOOL_INPUT');
  await assert.rejects(spec.execute({ action: 'start', works: [{ title: '   ' }] }, exec), /需要一个名字/);
  await assert.rejects(spec.execute({ action: 'start', works: Array.from({ length: 11 }, (_, i) => ({ title: `A${i}` })) }, exec), /最多 10 条/);
  assert.equal(calls.length, 0);

  await spec.execute({ action: 'start', works: [{ title: '影片 A' }, { title: '影片 A' }] }, exec);
  const ids = calls[0].works.map(work => work.workId);
  assert.equal(new Set(ids).size, 2, 'two works with the same name still get their own id');
  assert.match(ids[0], /^w-[a-f0-9]{8}$/);
});

test('starting without a confirmation gate fails closed with BATCH_CONFIRM_REQUIRED', async () => {
  const { spec, calls } = tool({ confirmStart: null });
  await assert.rejects(spec.execute({ action: 'start', works: [{ title: 'A' }] }, exec), error => error.code === 'BATCH_CONFIRM_REQUIRED');
  assert.equal(calls.length, 0);
});

test('a work that fails to start is reported instead of looking finished', async () => {
  const { spec } = tool({
    startBatch: input => ({ view: { batchId: input.batchId, works: [{ workId: 'w', title: '影片 A', state: 'needsAttention', lastError: { code: 'BATCH_PART_UNOPENED', message: '建不出作品影片' } }] } }),
  });
  const answer = await spec.execute({ action: 'start', works: [{ title: '影片 A' }] }, exec);
  assert.match(answer.text, /需要处理（建不出作品影片）/);
});
