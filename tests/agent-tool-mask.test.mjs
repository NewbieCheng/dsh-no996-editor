import assert from 'node:assert/strict';
import test from 'node:test';
import { createAgentToolMask } from '../src/native/agent-tool-mask.mjs';

const definition = name => ({ name });
function fixture() {
  const global = new Map(['read', 'film', 'image', 'foreign'].map(name => [name, definition(name)]));
  const root = { definitions: () => [...global.values()] };
  const policy = createAgentToolMask({ globalTools: root });
  function agentWith(locals = []) {
    const masks = new Set();
    const guards = new Set();
    const local = new Map(locals.map(item => [item.name, item]));
    const visible = () => {
      const result = new Map([...global].filter(([name]) => [...masks].every(mask => mask.has(name))));
      for (const [name, item] of local) result.set(name, item);
      return [...result.values()];
    };
    const tools = {
      definitions: visible,
      get: name => visible().find(item => item.name === name),
      restrict({ allow }) {
        if (!allow.length || allow.some(name => !global.has(name))) throw new Error('unknown');
        const mask = new Set(allow); masks.add(mask); return () => masks.delete(mask);
      },
      guard(fn) { guards.add(fn); return () => guards.delete(fn); },
    };
    const agent = { ctx: { get: name => name === 'tools' ? tools : undefined } };
    return { agent, visible: () => visible().map(item => item.name),
      denied: name => [...guards].some(guard => guard({ agent, name })), local, masks, guards };
  }
  return { global, policy, agentWith };
}

test('one agent sees only verified global definitions and can opt in exactly one', () => {
  const { global, policy, agentWith } = fixture();
  const a = agentWith(); const b = agentWith();
  const allowed = new Map([['read', global.get('read')], ['film', global.get('film')]]);
  policy.apply(a.agent, allowed);
  assert.deepEqual(a.visible(), ['read', 'film']);
  assert.deepEqual(b.visible(), ['read', 'film', 'image', 'foreign']);
  assert.equal(a.denied('foreign'), true);
  global.set('new-plugin', definition('new-plugin'));
  assert.equal(a.visible().includes('new-plugin'), false, 'new global registrations do not enter an existing allowlist');
  allowed.set('image', global.get('image'));
  assert.equal(a.denied('image'), true, 'the caller cannot mutate a committed allowlist');
  policy.apply(a.agent, allowed);
  assert.deepEqual(a.visible(), ['read', 'film', 'image']);
  assert.equal(a.denied('image'), false);
  assert.equal(a.masks.size, 1);
  policy.remove(a.agent);
  assert.equal(a.guards.size, 0);
  assert.equal(a.visible().length, 5);
});

test('unverified local tools, changed identities and empty intersections fail closed', () => {
  const { global, policy, agentWith } = fixture();
  const a = agentWith([definition('local-foreign')]);
  const allowed = new Map([['read', global.get('read')]]);
  assert.throws(() => policy.apply(a.agent, allowed), { code: 'TOOL_MASK_UNAVAILABLE' });
  assert.equal(a.masks.size, 0, 'failed registration is fully disposed');
  a.local.clear();
  policy.apply(a.agent, allowed);
  policy.verify(a.agent);
  a.local.set('late', definition('late'));
  assert.throws(() => policy.verify(a.agent), { code: 'TOOL_MASK_UNAVAILABLE' });
  a.local.clear();
  const stale = global.get('read');
  global.set('read', definition('read'));
  assert.throws(() => policy.verify(a.agent), { code: 'TOOL_MASK_UNAVAILABLE' });
  assert.equal(a.denied('read'), true, 'a replaced tool cannot execute under old approval');
  assert.throws(() => policy.apply(a.agent, new Map([['read', stale]])), { code: 'TOOL_MASK_UNAVAILABLE' });
  assert.equal(a.masks.size, 1, 'a failed update retains the earlier restriction');
  assert.throws(() => policy.apply(a.agent, new Map()), { code: 'TOOL_MASK_UNAVAILABLE' });
  policy.dispose();
});

test('a scoped tool cannot impersonate an approved global name', () => {
  const { global, policy, agentWith } = fixture();
  const a = agentWith([definition('read')]);
  assert.throws(() => policy.apply(a.agent, new Map([['read', global.get('read')]])), { code: 'TOOL_MASK_UNAVAILABLE' });
  assert.equal(a.masks.size, 0);
});
