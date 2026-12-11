// Optional test against the release source checkout. No profile, model or server.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { build } from 'esbuild';
import { createAgentToolMask } from '../src/native/agent-tool-mask.mjs';
import { createDshNativeAgentService } from '../src/native/dsh-native-agent-service.mjs';
import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';
import { apply as applyFilmPrompt } from '../src/native/openfilm-prompt.mjs';
import { setSimpleQuestionHint } from '../src/native/film-prompt-context.mjs';
import { toolVisibleForWorkMode } from '../src/studio/tool-exposure.mjs';
import { createModeTool } from '../src/tools/mode-tool.mjs';

const root = process.env.DSH_PINNED_SOURCE;
test('release tool registry preserves identities and scopes masks to the exact Agent', { skip: !root && 'set DSH_PINNED_SOURCE to the pinned DSH source checkout' }, async () => {
  const at = (...parts) => path.join(root, ...parts);
  const source = readFileSync(at('packages/core/agent-loop/src/agent.ts'), 'utf8');
  const preStep = source.slice(source.indexOf('private async preStep('), source.indexOf('private toolsChanged('));
  const order = ['this.inbox.claim(', 'this.loopCtx.tools.resolve(', 'this.loopCtx.systemPrompt.assemble(', "'agent/pre-step'"].map(text => preStep.indexOf(text));
  assert.ok(order.every(position => position >= 0));
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'the release claims before tool resolution and emits pre-step after assembly');
  const entries = [at('vendor/cordis/src/index.ts'), at('packages/core/scope/src/index.ts'), at('packages/core/system-prompt/src/index.ts'), at('packages/core/tools/src/index.ts')];
  const result = await build({
    stdin: { contents: entries.map(p => `export * from ${JSON.stringify(p.replaceAll('\\', '/'))};`).join('\n'), resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'esm', metafile: true,
    alias: {
      '@deepseek-ai/cordis': entries[0],
      '@deepseek-ai/cosmokit': at('vendor/cosmokit/src/index.ts'),
      '@deepseek-ai/schemastery': at('vendor/schemastery/src/index.ts'),
      '@deepseek-ai/dsh-scope': entries[1],
      '@deepseek-ai/dsh-llm': at('packages/util/error/src/index.ts'),
      '@deepseek-ai/dsh-util-values': at('packages/util/values/src/index.ts'),
    },
  });
  assert.ok(Object.keys(result.metafile.inputs).every(input => !input.replaceAll('\\', '/').includes('/node_modules/')));
  const runtime = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`);
  const ctx = new runtime.Context();
  await ctx.plugin(runtime.SystemPrompt, {});
  await ctx.plugin(runtime.ToolsService);
  ctx.tools.setExecutor({ describe: definitions => ({ schemas: definitions.map(({ name, description, parameters }) => ({ name, description, parameters })) }), execute: async () => ({}) });
  const make = name => ({ name, description: name, parameters: { type: 'object', properties: {} }, output: { schema: { type: 'string' }, render: () => [] }, execute: async () => name });
  const read = make('read'); const film = make('film'); const extra = make('extra');
  const unregisterRead = ctx.tools.register(read); ctx.tools.register(film); ctx.tools.register(extra);
  let aScope; let bScope;
  const a = { id: 'a' }; const b = { id: 'b' };
  await ctx.plugin(Object.assign(inner => { aScope = runtime.createScope(inner, a); bScope = runtime.createScope(inner, b); }, { inject: ['tools', 'systemPrompt'] }));
  a.ctx = aScope.ctx; b.ctx = bScope.ctx;
  applyFilmPrompt(a.ctx);
  const mask = createAgentToolMask({ globalTools: ctx.tools });
  const signal = new AbortController().signal;
  try {
    assert.equal(ctx.tools.get('read', a), read);
    assert.equal(ctx.tools.definitions().find(item => item.name === 'read'), read);
    mask.apply(a, new Map([['read', read], ['film', film]]));
    assert.deepEqual(ctx.tools.schemas(a).map(item => item.name), ['read', 'film']);
    assert.deepEqual(ctx.tools.schemas(b).map(item => item.name), ['read', 'film', 'extra']);
    const empty = b.ctx.tools.restrict({ allow: [] });
    assert.deepEqual(ctx.tools.schemas(b), [], 'an empty allow list denies all globals');
    const local = b.ctx.tools.register(make('still-scoped'));
    assert.deepEqual(ctx.tools.schemas(b).map(item => item.name), ['still-scoped'], 'scope-local tools remain despite the empty allow list');
    local(); empty();
    let replacementScope;
    const replacement = { id: a.id };
    await ctx.plugin(Object.assign(inner => { replacementScope = runtime.createScope(inner, replacement); }, { inject: ['tools', 'systemPrompt'] }));
    replacement.ctx = replacementScope.ctx;
    mask.apply(replacement, new Map([['read', read]]));
    mask.remove(a);
    mask.verify(replacement);
    assert.deepEqual(ctx.tools.schemas(replacement).map(item => item.name), ['read'], 'retiring the old Agent does not lift the replacement mask');
    mask.remove(replacement);
    await replacementScope.dispose();
    mask.apply(a, new Map([['read', read], ['film', film]]));
    mask.verify(a);
    const disposeLate = a.ctx.tools.register(make('late-scoped'));
    assert.throws(() => mask.verify(a), { code: 'TOOL_MASK_UNAVAILABLE' }, 'new scoped registrations require rejecting the step');
    disposeLate();
    mask.verify(a);
    const admitted = await ctx.tools.resolve({ agent: a, signal, modelSelection: {} });
    assert.deepEqual(ctx.tools.schemas(a, admitted).map(item => item.name), ['read', 'film']);
    assert.equal(ctx.tools.checkGuards({ agent: a, name: 'read' }), undefined);
    assert.ok(ctx.tools.checkGuards({ agent: a, name: 'extra' }));
    assert.ok(ctx.tools.checkGuards({ agent: a, name: 'run_code' }), 'the prototype also blocks PTC transport and must not be mounted');
    mask.apply(a, new Map([['read', read]]));
    assert.ok(ctx.tools.checkGuards({ agent: a, name: 'film' }), 'revoked tool is denied before dispatch');
    assert.equal(ctx.tools.get('film', a, admitted), undefined, 'the already admitted set cannot restore a revoked tool');
    mask.apply(a, new Map([['read', read], ['film', film]]));
    const scopedImpostor = make('read');
    const disposeImpostor = a.ctx.tools.register(scopedImpostor);
    assert.ok(ctx.tools.checkGuards({ agent: a, name: 'read' }), 'shadowed approved name is denied');
    assert.throws(() => mask.verify(a), { code: 'TOOL_MASK_UNAVAILABLE' });
    assert.equal(ctx.tools.get('read', a, admitted), undefined, 'stale admission cannot revive a replaced definition');
    disposeImpostor(); admitted.dispose();
    assert.deepEqual(ctx.tools.schemas(a, admitted), []);
    unregisterRead();
    await ctx.plugin(Object.assign(inner => { inner.tools.register(read); }, { inject: ['tools'] }));
    assert.equal(ctx.tools.get('read', a), read, 'a different plugin can register the same definition object');
    mask.verify(a); // Identity alone does not prove the registering plugin remained the same.
    mask.remove(a);

    // Actual release registry calls our async condition before resolving the rest
    // of this step. The event is delivered in the real loop's claim-before-resolve
    // order, without invoking a model or touching a real session/profile.
    const projectPath = mkdtempSync(path.join(tmpdir(), 'no996-pinned-admission-'));
    a.session = { id: 'a', header: { cwd: projectPath, agentPreset: 'openfilm-video-editing' } };
    const store = createDshSessionStore();
    store.setSession('proj_abc123', 'conv-1', { sessionId: 'a', cwd: projectPath });
    const listeners = new Map();
    let boundary = { lastTurn: 1, openTurnStartSeq: 10, lastStepStartSeq: null };
    const host = {
      sessionController: {},
      agents: { get: id => id === 'a' ? a : undefined, turnBoundaryOf: () => boundary },
      on: (name, listener) => { listeners.set(name, listener); return () => listeners.delete(name); },
    };
    const native = createDshNativeAgentService({
      ctx: host, store, emit: async () => true,
      verifier: async () => ({ projectId: 'proj_abc123', path: projectPath }),
      canRestoreAgent: () => true,
    });
    try {
      ctx.tools.register(make('no996_guide'), { when: ({ agent, signal: stepSignal }) => native.ensureAgentBinding(agent, stepSignal) });
      for (const name of ['no996_batch', 'no996_storyboard', 'no996_clip', 'no996_transcribe', 'no996_export', 'no996_assets', 'no996_audio', 'no996_cutout', 'no996_template']) {
        ctx.tools.register(make(name), { when: ({ agent }) => native.isProjectAgent(agent) && toolVisibleForWorkMode(name, native.getWorkMode('proj_abc123', 'conv-1')) });
      }
      ctx.tools.register(createModeTool({ isProjectAgent: agent => native.isProjectAgent(agent),
        projectOf: agent => native.projectOfAgent(agent), getMode: (...args) => native.getWorkMode(...args),
        setMode: (...args) => native.setWorkMode(...args),
      }), { when: ({ agent }) => native.isProjectAgent(agent) });
      let stageAvailable = false;
      ctx.tools.register(make('no996_runtime_edit'), { when: ({ agent }) => native.isProjectAgent(agent) && stageAvailable });
      const claim = text => listeners.get('agent/inbox/claimed')({ agent: a, turn: boundary.lastTurn, message: { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] } });
      claim('帮我做一条视频');
      const first = await ctx.tools.resolve({ agent: a, signal, modelSelection: {} });
      assert.ok(ctx.tools.schemas(a, first).some(item => item.name === 'no996_batch'), 'the first admitted request sees production tools');
      const productionPrompt = runtime.renderPrompt(await ctx.systemPrompt.assemble({ scope: a, toolSet: first }));
      assert.match(productionPrompt, /MANDATORY MOTION STANDARD/);
      first.dispose();
      // The pinned approval service injects a user-approval notice without
      // replacing the Agent. It is not a user task or a new mode request.
      boundary = { lastTurn: 1, openTurnStartSeq: 10, lastStepStartSeq: 11 };
      listeners.get('agent/inbox/claimed')({ agent: a, turn: 1, message: { role: 'user', source: { kind: 'user-approval' }, content: [{ type: 'text', text: 'approval changed' }] } });
      const afterPermission = await ctx.tools.resolve({ agent: a, signal, modelSelection: {} });
      assert.ok(ctx.tools.schemas(a, afterPermission).some(item => item.name === 'no996_batch'), 'approval notice does not hide production tools');
      assert.equal(native.getWorkMode('proj_abc123', 'conv-1').effective, 'produce');
      afterPermission.dispose();
      boundary = { lastTurn: 2, openTurnStartSeq: 20, lastStepStartSeq: 11 };
      claim('什么是分镜？');
      const second = await ctx.tools.resolve({ agent: a, signal, modelSelection: {} });
      assert.ok(!ctx.tools.schemas(a, second).some(item => item.name === 'no996_batch'), 'a new question returns to the small tool set');
      let craft;
      applyFilmPrompt({ systemPrompt: { section: section => { if (section.name.endsWith(':craft')) craft = section.text; } } });
      assert.equal(craft({ scope: a }), '', 'the verified simple-question first step omits the craft section');
      const questionPrompt = runtime.renderPrompt(await ctx.systemPrompt.assemble({ scope: a, toolSet: second }));
      assert.doesNotMatch(questionPrompt, /MANDATORY MOTION STANDARD/);
      assert.match(craft({ scope: b }), /MANDATORY MOTION STANDARD/, 'another Agent retains the full prompt');
      boundary = { lastTurn: 2, openTurnStartSeq: 20, lastStepStartSeq: 21 };
      assert.match(craft({ scope: a }), /MANDATORY MOTION STANDARD/, 'later steps cannot reuse a first-step hint');
      boundary = { lastTurn: 3, openTurnStartSeq: 30, lastStepStartSeq: 21 };
      assert.match(craft({ scope: a }), /MANDATORY MOTION STANDARD/, 'a later turn cannot reuse a stale hint');
      boundary = { lastTurn: 2, openTurnStartSeq: 20, lastStepStartSeq: 11 };
      const reset = setSimpleQuestionHint(a, () => false);
      const baselineQuestion = runtime.renderPrompt(await ctx.systemPrompt.assemble({ scope: a, toolSet: second }));
      reset();
      assert.ok(baselineQuestion.length - questionPrompt.length > 1000, 'the same question and tool set have a smaller assembled prompt');
      second.dispose();

      const tasks = [
        { text: '什么是分镜？', phase: 'chat', present: ['no996_clip', 'no996_export'], absent: ['no996_storyboard', 'no996_transcribe', 'no996_batch'] },
        { text: '帮我设计分镜', phase: 'design', present: ['no996_storyboard', 'no996_clip'], absent: ['no996_transcribe', 'no996_batch'] },
        { text: '帮我做一条视频', phase: 'produce', present: ['no996_storyboard', 'no996_transcribe', 'no996_batch', 'no996_clip'] },
        { text: '帮我剪一条口播视频', phase: 'produce', present: ['no996_transcribe', 'no996_storyboard', 'no996_clip'] },
        { text: '请导出', phase: 'chat', present: ['no996_export', 'no996_clip'], absent: ['no996_batch'] },
        { text: '分别做三条视频', phase: 'chat', present: ['no996_clip'], absent: ['no996_batch'] },
        { text: '不要导出，先看看', phase: 'chat', present: ['no996_export', 'no996_clip'], absent: ['no996_batch'] },
      ];
      for (let i = 0; i < tasks.length; i++) {
        const task = tasks[i];
        native.setWorkMode('proj_abc123', 'conv-1', { mode: 'auto' });
        boundary = { lastTurn: i + 4, openTurnStartSeq: (i + 4) * 10, lastStepStartSeq: (i + 3) * 10 + 1 };
        claim(task.text);
        const set = await ctx.tools.resolve({ agent: a, signal, modelSelection: {} });
        const names = new Set(ctx.tools.schemas(a, set).map(item => item.name));
        assert.equal(native.getWorkMode('proj_abc123', 'conv-1').effective, task.phase, task.text);
        for (const name of task.present) assert.ok(names.has(name), `${task.text}: ${name} must be available`);
        for (const name of task.absent ?? []) assert.ok(!names.has(name), `${task.text}: ${name} must be hidden`);
        assert.equal(native.getWorkMode('proj_abc123', 'conv-1').autoExport, false, 'intent never grants export permission');
        set.dispose();
      }
      native.setWorkMode('proj_abc123', 'conv-1', { mode: 'design' });
      boundary = { lastTurn: 20, openTurnStartSeq: 200, lastStepStartSeq: 190 };
      claim('帮我做一条视频');
      const manual = await ctx.tools.resolve({ agent: a, signal, modelSelection: {} });
      assert.equal(native.getWorkMode('proj_abc123', 'conv-1').mode, 'design', 'manual mode overrides the production hint');
      assert.ok(!ctx.tools.schemas(a, manual).some(item => item.name === 'no996_transcribe'));
      manual.dispose();

      // Same task, same starting phase and registry. The baseline skips only
      // the new intent hint; neither arm executes a tool or calls a model.
      const fallbackTasks = [
        { text: '素材还没上传，先规划镜头', phase: 'design', required: ['no996_assets', 'no996_storyboard'] },
        { text: '把旁白下的音乐压低一点', phase: 'produce', required: ['no996_audio'] },
        { text: '请把这段人像的背景抠掉', phase: 'produce', required: ['no996_cutout'] },
        { text: '先比较两个模板，不要应用', phase: 'design', required: ['no996_template'] },
        { text: '把舞台主标题改为开场', phase: 'chat', stage: true, required: ['no996_runtime_edit'] },
        { text: '把舞台主标题改为开场', phase: 'chat', stage: false, required: ['no996_clip'] },
      ];
      async function capture({ text, phase, stage }, classify) {
        stageAvailable = stage === true;
        native.setWorkMode('proj_abc123', 'conv-1', { mode: 'auto', effective: phase });
        const turn = boundary.lastTurn + 1;
        boundary = { lastTurn: turn, openTurnStartSeq: turn * 10, lastStepStartSeq: (turn - 1) * 10 + 1 };
        if (classify) claim(text);
        const set = await ctx.tools.resolve({ agent: a, signal, modelSelection: {} });
        try {
          const assembly = await ctx.systemPrompt.assemble({ scope: a, toolSet: set });
          return { phase: native.getWorkMode('proj_abc123', 'conv-1').effective,
            names: assembly.tools.map(tool => tool.name),
            prompt: runtime.renderPrompt(assembly), schemas: JSON.stringify(assembly.tools) };
        } finally { set.dispose(); }
      }
      // Scripted model: choose the admitted tool, request a correction with
      // the actual mode tool if needed, then finish after the tool result.
      // This runs successive steps of one turn, not several independent captures.
      const coldTasks = [
        { text: '请列出项目素材', phase: 'design', tool: 'no996_assets' },
        { text: '帮我搜索剪辑模板', phase: 'design', tool: 'no996_template' },
        { text: '请降低背景音乐音量', phase: 'design', tool: 'no996_audio' },
        { text: '转写这段口播', phase: 'produce', tool: 'no996_transcribe' },
        { text: '请给这段人像抠像', phase: 'produce', tool: 'no996_cutout' },
      ];
      async function scriptedTurn(task, classify, initial = 'chat') {
        native.setWorkMode('proj_abc123', 'conv-1', { mode: 'auto', effective: initial });
        const turn = boundary.lastTurn + 1;
        boundary = { lastTurn: turn, openTurnStartSeq: turn * 10, lastStepStartSeq: (turn - 1) * 10 + 1 };
        if (classify) claim(task.text);
        const requests = [];
        let toolResult;
        for (let step = 1; step <= 3; step++) {
          const set = await ctx.tools.resolve({ agent: a, signal, modelSelection: {} });
          try {
            const assembly = await ctx.systemPrompt.assemble({ scope: a, toolSet: set });
            requests.push({ prompt: runtime.renderPrompt(assembly), schemas: JSON.stringify(assembly.tools) });
            boundary = { ...boundary, lastStepStartSeq: turn * 10 + step };
            if (!task.tool || toolResult) return { requests, toolResult };
            const target = ctx.tools.get(task.tool, a, set);
            if (target) toolResult = await target.execute({}, { agent: a, signal });
            else {
              assert.equal(step, 1, 'a correction must admit the tool on the next request');
              await ctx.tools.get('no996_mode', a, set).execute({ phase: task.phase }, { agent: a, signal });
            }
          } finally { set.dispose(); }
        }
        assert.fail('scripted turn did not finish within its request budget');
      }
      for (const task of coldTasks) {
        const baseline = await scriptedTurn(task, false);
        const candidate = await scriptedTurn(task, true);
        assert.equal(baseline.requests.length, 3, task.text);
        assert.equal(candidate.requests.length, 2, task.text);
        assert.equal(candidate.toolResult, task.tool);
        assert.equal(candidate.toolResult, baseline.toolResult);
        assert.deepEqual(candidate.requests, baseline.requests.slice(1), 'same task requests after removing the correction step');
        assert.equal(native.getWorkMode('proj_abc123', 'conv-1').autoExport, false);
      }
      const questionTask = { text: '什么是分镜？' };
      const baselineChat = await scriptedTurn(questionTask, false);
      const candidateChat = await scriptedTurn(questionTask, true);
      assert.equal(baselineChat.requests.length, 1);
      assert.equal(candidateChat.requests.length, 1);
      assert.equal(candidateChat.requests[0].schemas, baselineChat.requests[0].schemas);
      assert.ok(baselineChat.requests[0].prompt.length - candidateChat.requests[0].prompt.length > 1000);
      for (const task of fallbackTasks) {
        const baseline = await capture(task, false);
        const candidate = await capture(task, true);
        assert.deepEqual(candidate, baseline, `${task.text}: an unclassified request preserves the existing request surface`);
        for (const name of task.required) assert.ok(candidate.names.includes(name), `${task.text}: requires ${name}`);
        assert.equal(candidate.names.includes('no996_runtime_edit'), task.stage === true, 'stage tool requires a stage');
      }
    } finally { await native.close(); }
  } finally {
    mask.dispose();
    await aScope.dispose(); await bScope.dispose();
  }
});
