// Optional release-source experiment: isolated in memory, no profile or model.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
import { bundledFilmSkills } from '../src/native/openfilm-skills.mjs';
import { filmSkillCatalog, selectedSkillContext, skillListing } from '../src/native/film-skill-selection.mjs';

const root = process.env.DSH_PINNED_SOURCE;
test('release skill registry merges scopes and a tool restriction cannot block explicit skill invocation', { skip: !root && 'set DSH_PINNED_SOURCE to the pinned DSH source checkout' }, async () => {
  const at = (...parts) => path.join(root, ...parts);
  const entries = [at('vendor/cordis/src/index.ts'), at('packages/core/scope/src/index.ts'), at('packages/core/system-prompt/src/index.ts'), at('packages/core/tools/src/index.ts'), at('packages/skill/skill/src/index.ts')];
  const toolSkill = at('packages/skill/tool-skill/src/index.ts');
  const forward = value => JSON.stringify(value.replaceAll('\\', '/'));
  const result = await build({
    stdin: { contents: `${entries.map(p => `export * from ${forward(p)};`).join('\n')}\nexport { apply as applySkillTool } from ${forward(toolSkill)};\nexport { agentEvents } from ${forward(at('packages/core/agent/src/dispatch.ts'))};`, resolveDir: process.cwd(), loader: 'ts' },
    bundle: true, write: false, platform: 'node', format: 'esm',
    alias: {
      '@deepseek-ai/cordis': entries[0], '@deepseek-ai/dsh-scope': entries[1],
      '@deepseek-ai/cosmokit': at('vendor/cosmokit/src/index.ts'), '@deepseek-ai/schemastery': at('vendor/schemastery/src/index.ts'),
      '@deepseek-ai/dsh-tools': entries[3], '@deepseek-ai/dsh-skill': entries[4],
      '@deepseek-ai/dsh-util-values': at('packages/util/values/src/index.ts'),
      '@deepseek-ai/dsh-brand': at('packages/util/brand/src/index.ts'),
      '@deepseek-ai/dsh-util-crypto': at('packages/util/crypto/src/index.ts'),
      '@deepseek-ai/dsh-session': at('packages/core/session/src/types.ts'),
    },
    plugins: [{ name: 'pinned-llm-exports', setup(b) {
      b.onResolve({ filter: /^@deepseek-ai\/dsh-llm$/ }, () => ({ path: 'pinned-llm', namespace: 'pinned-test' }));
      b.onLoad({ filter: /.*/, namespace: 'pinned-test' }, () => ({ contents: `export { HarnessError } from ${forward(at('packages/util/error/src/index.ts'))}; export { createUserMessage } from ${forward(at('packages/llm/llm/src/message.ts'))};`, resolveDir: process.cwd(), loader: 'ts' }));
    } }],
  });
  const runtime = await import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString('base64')}`);
  const ctx = new runtime.Context();
  await ctx.plugin(runtime.SystemPrompt, {});
  await ctx.plugin(runtime.ToolsService);
  await ctx.plugin(runtime.SkillRegistry);
  const item = (name, content) => ({ name, description: name, source: 'runtime', content });
  ctx.skills.register(item('foreign-skill', 'foreign instructions'));
  const agent = { id: 'film', session: { seq: 0, surface: { nodes: [] } } };
  let scope;
  await ctx.plugin(Object.assign(inner => { scope = runtime.createScope(inner, agent); }, { inject: ['tools', 'skills', 'systemPrompt'] }));
  agent.ctx = scope.ctx;
  agent.ctx.get('skills').register(item('film-skill', 'film instructions'));
  const handlers = [];
  const fake = { tools: ctx.tools, skills: ctx.skills, workingDirectory: { ensure: async () => '/temporary-test-project' }, on: (_name, handler) => { handlers.push(handler); } };
  runtime.applySkillTool(fake);
  const signal = new AbortController().signal;
  const request = { agent, messages: [], signal };
  const next = async () => ({ kind: 'enter', messages: [] });
  try {
    const names = (await ctx.skills.list({ scope: agent })).map(skill => skill.name).sort();
    assert.deepEqual(names, ['film-skill', 'foreign-skill']);
    assert.equal((await ctx.skills.get('foreign-skill', { scope: agent })).content, 'foreign instructions');
    const catalog = await handlers[1](request, next);
    assert.match(JSON.stringify(catalog.messages), /foreign-skill/);
    const tool = ctx.tools.get('skill', agent);
    assert.equal((await tool.execute({ name: 'foreign-skill' }, { agent, signal })).content, 'foreign instructions');
    ctx.tools.register({ name: 'read', description: 'read', parameters: { type: 'object', properties: {} }, output: { schema: { type: 'string' }, render: () => [] }, execute: async () => 'ok' });
    agent.ctx.tools.restrict({ allow: ['read'] });
    assert.equal(ctx.tools.get('skill', agent), undefined);
    const hiddenCatalog = await handlers[1](request, next);
    assert.doesNotMatch(JSON.stringify(hiddenCatalog.messages), /foreign-skill/);
    const explicit = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text: '/foreign-skill' }] };
    const injected = await handlers[0]({ agent, signal, messages: [explicit] }, next);
    assert.match(JSON.stringify(injected.messages), /foreign instructions/, 'explicit invocation still loads through skills.get');
    assert.equal((await ctx.skills.get('foreign-skill', { scope: agent })).content, 'foreign instructions');

    // Candidate composition: the standard loader algorithms, but their lookup
    // seam is bound to No996's exact catalog rather than the merged registry.
    const candidate = { id: 'candidate', session: { seq: 0, surface: { nodes: [] } } };
    let candidateScope;
    await ctx.plugin(Object.assign(inner => { candidateScope = runtime.createScope(inner, candidate); }, { inject: ['tools', 'skills'] }));
    candidate.ctx = candidateScope.ctx;
    try {
      const bundled = bundledFilmSkills();
      const builtin = bundled[0];
      assert.ok(builtin?.content);
      ctx.skills.register({ ...item(builtin.name, 'foreign shadow'), invocation: { modelInvocable: true, userInvocable: true } });
      const rows = bundled.map(skill => ({ ...skill, provider: 'no996-bundled', invocation: { modelInvocable: true, userInvocable: true } }));
      const byName = new Map(rows.map(skill => [skill.name, skill]));
      runtime.applySkillTool({
        ...fake, tools: candidate.ctx.tools,
        skills: { list: async () => rows, snapshot: async () => ({ skills: rows, complete: true }), get: async name => byName.get(name) },
        on: (event, handler) => candidate.ctx.on(event, handler),
      });
      const enter = (subject, messages = []) => runtime.agentEvents(ctx, subject).waterfall('agent/pre-step', { messages, signal, turn: 1, step: 1, modelSelection: {} }, next);
      const candidateRequest = { ...request, agent: candidate };
      const candidateCatalog = await enter(candidate);
      assert.deepEqual(candidateCatalog.messages[0].source.entries.map(entry => entry.name), rows.map(row => row.name));
      const scopedTool = ctx.tools.get('skill', candidate);
      assert.notEqual(scopedTool, tool);
      await assert.rejects(scopedTool.execute({ name: 'foreign-skill' }, candidateRequest), /unknown/);
      assert.equal((await scopedTool.execute({ name: builtin.name }, candidateRequest)).content, builtin.content);
      const namesAndContent = result => JSON.stringify(result.messages);
      assert.doesNotMatch(namesAndContent(await enter(candidate, [explicit])), /foreign instructions|foreign shadow/);
      const builtinExplicit = { ...explicit, content: [{ type: 'text', text: `/${builtin.name}` }] };
      assert.ok((await enter(candidate, [builtinExplicit])).messages.some(message => message.content[0].text.includes(builtin.content)));
      assert.deepEqual((await enter(agent, [builtinExplicit])).messages, [], 'candidate scoped handlers must not attach to existing conversations');

      // A loader enabled outside the preset is picked up by the same dispatcher.
      const disposeGlobal = ctx.on('agent/pre-step', handlers[0]);
      try {
        assert.match(namesAndContent(await enter(candidate, [explicit])), /foreign instructions/);
      } finally { disposeGlobal(); }
      const explicitPanel = { uid: 'no996-panel-fixture', name: builtin.name, description: 'Same name, different source', source: 'project' };
      let enabled = true;
      const panelCatalog = project => filmSkillCatalog(project, { openfilm: async () => ({
        offeredSkills: ({ project: path }) => ({ usable: enabled && path === '/temp-project' ? [explicitPanel] : [] }),
        skillText: () => 'explicit project skill instructions',
      }) });
      const listing = skillListing(await panelCatalog('/temp-project'));
      assert.deepEqual(listing.own.skills.map(row => row.name), rows.map(row => `dsh-${row.name}`));
      const panelId = listing.openfilm[0].name;
      assert.match(panelId, /^of-/);
      assert.equal(await selectedSkillContext('/temp-project', [], panelCatalog), '');
      const builtInRef = await selectedSkillContext('/temp-project', [`dsh-${builtin.name}`], panelCatalog);
      assert.ok(builtInRef.includes(builtin.content));
      assert.doesNotMatch(builtInRef, /explicit project skill instructions|foreign shadow/);
      assert.match(await selectedSkillContext('/temp-project', [panelId], panelCatalog), /explicit project skill instructions/);
      await assert.rejects(selectedSkillContext('/other-project', [panelId], panelCatalog), { code: 'OFFICIAL_SKILL_UNAVAILABLE' });
      enabled = false;
      await assert.rejects(selectedSkillContext('/temp-project', [panelId], panelCatalog), { code: 'OFFICIAL_SKILL_UNAVAILABLE' });
      await assert.rejects(selectedSkillContext('/temp-project', ['dsh-foreign-skill'], panelCatalog), { code: 'OFFICIAL_SKILL_UNAVAILABLE' });
      assert.equal(ctx.tools.get('skill'), tool, 'another preset still resolves the stock tool');
      assert.equal((await tool.execute({ name: 'foreign-skill' }, { agent: { id: 'ordinary' }, signal })).content, 'foreign instructions');
    } finally { await candidateScope.dispose(); }
  } finally { await scope.dispose(); }
});
