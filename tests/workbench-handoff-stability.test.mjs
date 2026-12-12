import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { officialFacadeSource } from '../src/official/official-facade.mjs';
import { WORKBENCH_DIAG_EVENTS, createFilmTrace } from '../src/host/film-trace.mjs';
import { resolveOpenFilmCheckout } from '../scripts/resolve-openfilm-checkout.mjs';

const ROOT = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function readCheckoutFile(relPath) {
  const { realpath } = resolveOpenFilmCheckout({ root: ROOT });
  return readFileSync(join(realpath, relPath), 'utf8');
}

test('01-04 & 10-11: adoptConversationWorkbench hands off workbench, tabs, and page without breaking independent sessions', () => {
  const src = readCheckoutFile('packages/openfilm/studio/ui/src/lib/workbench-start.ts');
  assert.ok(src.includes('export function adoptConversationWorkbench('), 'adoptConversationWorkbench is exported');
  assert.ok(src.includes('export function adoptedDraftOf('), 'adoptedDraftOf is exported');
  assert.ok(src.includes('__no996AdoptConversationWorkbench'), 'global handoff bridge is registered');
  assert.ok(src.includes('WORKBENCH_DRAFT_ADOPTED'), 'adoption diagnostic is emitted');

  // Verify App.tsx invokes handoff synchronously BEFORE setSessionId(target).
  const appTsx = readCheckoutFile('apps/desktop/chat/src/App.tsx');
  const adoptIdx = appTsx.indexOf('__no996AdoptConversationWorkbench');
  const setSessIdx = appTsx.indexOf('setSessionId(target);');
  assert.ok(adoptIdx > 0 && setSessIdx > 0 && adoptIdx < setSessIdx,
    'App.tsx must adopt draft workbench before setSessionId(target)');
});

test('06-08 & 15: workbenches.tsx preserves mounted editor slot in place, checks showWorkbench result, and has recovery UI', () => {
  const wb = readCheckoutFile('packages/openfilm/studio/ui/src/shell/workbenches.tsx');
  assert.ok(wb.includes('adoptedDraftOf(windowProjectId, conversation)'), 'useWorkbenchShown preserves active workbench on draft adoption');
  assert.ok(wb.includes('slotId: `slot-'), 'useKeptConversations uses stable slotId to prevent remounting Cut editor');
  assert.ok(wb.includes("put.current.element.setAttribute('conversation', conversation)"), 'PluginElement updates conversation attribute in place');
  assert.ok(wb.includes("result === 'opened' || result === 'already-open'"), 'pickNewWorkbench closes new-tab only when open succeeds');
  assert.ok(wb.includes('data-no996-editor-recovery'), 'PluginElement renders recovery UI on mount stall');
  assert.ok(wb.includes('WORKBENCH_OPEN_BLOCKED'), 'blocked opens are logged');
  assert.ok(wb.includes('EDITOR_HEARTBEAT_TIMEOUT'), 'slow/stalled mounts emit heartbeat timeout diagnostic');
});

test('14: localAgents.probe() skips agent:models and agent:thinking when no conversation is attached yet (prevents 503)', async () => {
  const prevLocation = globalThis.location;
  Object.defineProperty(globalThis, 'location', {
    configurable: true,
    value: { pathname: '/projects/hpojj49E5OM4' },
  });
  const called = [];
  const facadeFactory = new Function(`return ${officialFacadeSource}`)();
  try {
    const facade = facadeFactory({
      invoke: async (channel, payload) => {
        called.push({ channel, payload });
        if (channel === 'agent:permission') return { preset: 'standard' };
        throw new Error(`unexpected ${channel}`);
      },
    });
    const res = await facade.localAgents.probe('deepseek');
    assert.equal(res.ok, true);
    assert.equal(called.some(c => c.channel === 'agent:models'), false, 'must not call agent:models with empty conversation');
    assert.equal(called.some(c => c.channel === 'agent:thinking'), false, 'must not call agent:thinking with empty conversation');
    assert.equal(called.some(c => c.channel === 'agent:permission'), true, 'project-scoped permission probe still works');
  } finally {
    if (prevLocation === undefined) delete globalThis.location;
    else Object.defineProperty(globalThis, 'location', { configurable: true, value: prevLocation });
  }
});

test('13, 16 & diagnostics: IMG category diagnostics, generating turn preservation, traceId merge, and 15 workbench trace events', () => {
  const proxy = readFileSync(join(ROOT, 'src/studio/studio-proxy.mjs'), 'utf8');
  assert.ok(proxy.includes('template-thumb') && proxy.includes('project-media'), 'IMG RESOURCE_LOAD_FAILED includes sanitized category');

  const chatStore = readCheckoutFile('apps/desktop/chat/src/lib/chat-store.ts');
  assert.ok(chatStore.includes("prior.turn.status === 'generating'"), 'readNativePage preserves in-flight generating turns on empty history');

  const drawer = readCheckoutFile('packages/openfilm/studio/ui/src/components/DiagnosticLogsDrawer.tsx');
  assert.ok(drawer.includes('mergedLayers'), 'DiagnosticLogsDrawer merges multi-layer entries sharing traceId + code');

  const workbenchesSrc = readCheckoutFile('packages/openfilm/studio/ui/src/shell/workbenches.tsx');
  assert.ok(workbenchesSrc.includes('const KEEP_CONVERSATIONS = 1;'), 'at most 1 mounted workbench slot per project prevents duplicate Cut instances starving HTTP/1.1 sockets');

  const appSrc = readCheckoutFile('apps/desktop/chat/src/App.tsx');
  assert.ok(appSrc.includes('读取原生会话超时'), 'readNativePage has a bounded timeout so history loading cannot hang indefinitely');

  const logged = [];
  const trace = createFilmTrace({ diagLog: { info: e => logged.push(e), warn: e => logged.push(e), error: e => logged.push(e) } });
  assert.equal(WORKBENCH_DIAG_EVENTS.length, 15);
  for (const ev of WORKBENCH_DIAG_EVENTS) {
    const rec = trace.emit(ev, {
      workbench: 'cut',
      previous: 'cut',
      next: 'new-tab',
      trigger: 'draft-materialized',
      reason: 'rearranging',
      phase: 'slow-mount',
      action: 'retry-mount',
      durationMs: 120,
      secretPath: 'C:\\Users\\Administrator\\secret.txt',
    });
    assert.ok(rec, `${ev} accepted`);
    assert.equal(rec.detail.secretPath, undefined, 'unlisted fields are stripped');
  }
  assert.equal(logged.length, 15);
});
