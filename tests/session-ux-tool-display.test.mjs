import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { classifyToolActivity, projectHistory } from '../src/native/session/history.mjs';
import { MODE_CHOICE_META, MODE_CHOICES } from '../src/native/mode-policy.mjs';
import { TOOL_MODE_DIAG_EVENTS, createFilmTrace } from '../src/host/film-trace.mjs';
import { resolveOpenFilmCheckout } from '../scripts/resolve-openfilm-checkout.mjs';

const ROOT = new URL('../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

function readCheckoutFile(relPath) {
  const { realpath } = resolveOpenFilmCheckout({ root: ROOT });
  return readFileSync(join(realpath, relPath), 'utf8');
}

test('01: replay of session-cd14e94a 10 tool calls classifies all 10 accurately without act=read or duplicate detail', () => {
  const records = [
    { event: { seq: 1, time: 1000, type: 'turn/start', data: {} } },
    { event: { seq: 2, time: 1001, type: 'user/message', data: { source: { kind: 'user', rpcId: 'r1' }, content: [{ type: 'text', text: '看看这个视频' }] } } },
    { event: { seq: 3, time: 1002, type: 'tool/call', data: { callId: 'c1', name: 'no996_film', arguments: { detail: 'summary' } } } },
    { event: { seq: 4, time: 1003, type: 'tool/result', data: { message: { toolCallId: 'c1', content: 'ok' } } } },
    { event: { seq: 5, time: 1004, type: 'tool/call', data: { callId: 'c2', name: 'glob', arguments: { pattern: 'pages/*.html' } } } },
    { event: { seq: 6, time: 1005, type: 'tool/result', data: { message: { toolCallId: 'c2', content: 'ok' } } } },
    { event: { seq: 7, time: 1006, type: 'tool/call', data: { callId: 'c3', name: 'no996_frame', arguments: { time: 2 } } } },
    { event: { seq: 8, time: 1007, type: 'tool/result', data: { message: { toolCallId: 'c3', content: 'ok' } } } },
    { event: { seq: 9, time: 1008, type: 'tool/call', data: { callId: 'c4', name: 'no996_frame', arguments: { time: 8 } } } },
    { event: { seq: 10, time: 1009, type: 'tool/result', data: { message: { toolCallId: 'c4', content: 'ok' } } } },
    { event: { seq: 11, time: 1010, type: 'tool/call', data: { callId: 'c5', name: 'no996_frame', arguments: { time: 12 } } } },
    { event: { seq: 12, time: 1011, type: 'tool/result', data: { message: { toolCallId: 'c5', content: 'ok' } } } },
    { event: { seq: 13, time: 1012, type: 'tool/call', data: { callId: 'c6', name: 'no996_frame', arguments: { time: 19 } } } },
    { event: { seq: 14, time: 1013, type: 'tool/result', data: { message: { toolCallId: 'c6', content: 'ok' } } } },
    { event: { seq: 15, time: 1014, type: 'tool/call', data: { callId: 'c7', name: 'read', arguments: { path: '/proj/pages/shot-01.html' } } } },
    { event: { seq: 16, time: 1015, type: 'tool/result', data: { message: { toolCallId: 'c7', content: 'ok' } } } },
    { event: { seq: 17, time: 1016, type: 'tool/call', data: { callId: 'c8', name: 'read', arguments: { path: '/proj/pages/shot-02.html' } } } },
    { event: { seq: 18, time: 1017, type: 'tool/result', data: { message: { toolCallId: 'c8', content: 'ok' } } } },
    { event: { seq: 19, time: 1018, type: 'tool/call', data: { callId: 'c9', name: 'read', arguments: { path: '/proj/pages/shot-03.html' } } } },
    { event: { seq: 20, time: 1019, type: 'tool/result', data: { message: { toolCallId: 'c9', content: 'ok' } } } },
    { event: { seq: 21, time: 1020, type: 'tool/call', data: { callId: 'c10', name: 'read', arguments: { path: '/proj/pages/shot-04.html' } } } },
    { event: { seq: 22, time: 1021, type: 'tool/result', data: { message: { toolCallId: 'c10', content: 'ok' } } } },
    { event: { seq: 23, time: 1022, type: 'assistant/message', data: { message: { content: [{ type: 'text', text: '分析完成。' }] } } } },
    { event: { seq: 24, time: 1023, type: 'turn/end', data: { reason: { kind: 'completed' } } } },
  ];

  const turns = projectHistory(records, 'proj1234', 'session-cd14e94a');
  assert.equal(turns.length, 1);
  const acts = turns[0].items.filter(item => item.kind === 'act');
  assert.equal(acts.length, 10);
  assert.deepEqual(
    acts.map(a => [a.act, a.detail]),
    [
      ['film.review', '影片摘要'],
      ['files.search', 'pages/*.html'],
      ['film.frames', '00:02'],
      ['film.frames', '00:08'],
      ['film.frames', '00:12'],
      ['film.frames', '00:19'],
      ['files.read', 'shot-01.html'],
      ['files.read', 'shot-02.html'],
      ['files.read', 'shot-03.html'],
      ['files.read', 'shot-04.html'],
    ],
  );
  for (const act of acts) {
    assert.notEqual(act.act, 'read', 'must never emit invalid bare act=read');
    assert.notEqual(act.detail, act.tool, 'detail must never duplicate tool name');
    assert.equal(act.pending, false);
  }
});

test('05 & 06: unknown tools fall back to tool.call and failed tools preserve failed=true', () => {
  const unknown = classifyToolActivity('some_future_tool', { foo: 'bar' });
  assert.deepEqual(unknown, { act: 'tool.call', detail: '', known: false });

  assert.equal(classifyToolActivity('no996_frame', { poster: true, width: 960 }).detail, '封面画面');
  assert.equal(classifyToolActivity('no996_storyboard', { action: 'read' }).act, 'film.review');
  assert.equal(classifyToolActivity('no996_storyboard', { action: 'write' }).act, 'scene.write');
  assert.equal(classifyToolActivity('no996_batch', { action: 'plan' }).act, 'film.review');
  assert.equal(classifyToolActivity('no996_batch', { action: 'start' }).act, 'film.arrange');
  assert.equal(classifyToolActivity('edit', { path: 'a/b/c.html' }).act, 'files.edit');

  const transcript = readCheckoutFile('apps/desktop/chat/src/lib/agent-transcript.ts');
  assert.ok(transcript.includes('function normalizeActKey('), 'agent-transcript re-classifies legacy act=read items by tool name');

  const turns = projectHistory([
    { event: { seq: 1, time: 1000, type: 'turn/start', data: {} } },
    { event: { seq: 2, time: 1001, type: 'user/message', data: { source: { kind: 'user', rpcId: 'r2' }, content: [{ type: 'text', text: 'test' }] } } },
    { event: { seq: 3, time: 1002, type: 'tool/call', data: { callId: 'cf', name: 'no996_clip', arguments: { action: 'trim' } } } },
    { event: { seq: 4, time: 1003, type: 'tool/result', data: { message: { toolCallId: 'cf', isError: true, content: 'permission denied' } } } },
    { event: { seq: 5, time: 1004, type: 'turn/end', data: { reason: { kind: 'completed' } } } },
  ], 'proj1234', 'sess-err');
  const act = turns[0].items.find(i => i.kind === 'act');
  assert.equal(act.failed, true, 'failed tool call must preserve failed state');
});

test('04, 08-12: AgentActivityRow safe fallback, sidebar spinner, removed 3rd-party card, and unified 4 modes', () => {
  const activityRow = readCheckoutFile('apps/desktop/chat/src/components/AgentActivityRow.tsx');
  assert.ok(activityRow.includes('function safeActLabel('), 'AgentActivityRow guards against raw actDone.* keys');
  assert.ok(activityRow.includes('I18N_KEY_MISSING'), 'missing translation keys report diagnostic');
  assert.ok(activityRow.includes('cleanDetail'), 'ActivityLine deduplicates tool name vs detail');

  const sidebar = readFileSync(join(ROOT, 'src/ui/sidebar-editing.mjs'), 'utf8');
  assert.equal(sidebar.includes("title.append('运行中 · ')"), false, 'sidebar removes running text prefix from title');
  assert.ok(sidebar.includes('data-no996-running-spinner'), 'sidebar renders right-side running spinner');
  assert.ok(sidebar.includes('prefers-reduced-motion: reduce'), 'spinner respects reduced motion');
  assert.ok(sidebar.includes('data-no996-waiting-indicator'), 'waiting-for-auth is distinguished from normal running');

  const settings = readFileSync(join(ROOT, 'src/ui/settings-section.mjs'), 'utf8');
  assert.equal(settings.includes('第三方工具与技能'), false, 'non-functional third-party settings card is removed');
  assert.equal(settings.includes('AgentExtensionControls'), false, 'unused AgentExtensionControls import is removed');
  assert.ok(settings.includes('技能与创作提示词'), 'real skills & creation library card is preserved');

  assert.deepEqual([...MODE_CHOICES], ['auto', 'chat', 'design', 'produce']);
  assert.equal(MODE_CHOICE_META.auto.label, '自动');
  assert.equal(MODE_CHOICE_META.chat.label, '仅讨论');
  assert.equal(MODE_CHOICE_META.design.label, '出方案');
  assert.equal(MODE_CHOICE_META.produce.label, '动手剪辑');

  const zh = readCheckoutFile('apps/desktop/chat/src/i18n/locales/zh-CN.ts');
  assert.equal(zh.includes('智能自动'), false, 'legacy 智能自动 copy removed');
  assert.equal(zh.includes('快速对话'), false, 'legacy 快速对话 copy removed');
  assert.equal(zh.includes('改单句字幕'), false, 'conflicting chat write promise removed');
  assert.equal(zh.includes('全速出片'), false, 'overpromising copy removed');
  assert.equal(zh.includes('100 分自检'), false, 'overpromising copy removed');
  assert.ok(zh.includes("label_chat: '仅讨论'"));
  assert.ok(zh.includes("label_design: '出方案'"));
  assert.ok(zh.includes("label_produce: '动手剪辑'"));

  const pill = readCheckoutFile('apps/desktop/chat/src/components/WorkModePill.tsx');
  assert.ok(pill.includes('data-work-mode-effective={effective}'), 'auto mode displays current effective phase');
  assert.ok(pill.includes('当前阶段：'), 'auto mode phase label is rendered');
});

test('16: film-trace accepts all 11 new tool & mode diagnostic events with redaction', () => {
  const logged = [];
  const trace = createFilmTrace({ diagLog: { info: e => logged.push(e), warn: e => logged.push(e), error: e => logged.push(e) } });
  assert.equal(TOOL_MODE_DIAG_EVENTS.length, 11);
  for (const ev of TOOL_MODE_DIAG_EVENTS) {
    const rec = trace.emit(ev, {
      sessionHash: 'a71c90',
      choice: 'auto',
      effective: 'chat',
      scope: 'bound',
      autoExport: false,
      visibleFilmTools: 5,
      reasonCode: 'AUTO_INTENT_HINT',
      tool: 'no996_film',
      key: 'actDone.read',
      totalTools: 10,
      knownTools: 10,
      unknownTools: 0,
      durationMs: 12,
      // Untrusted raw content must be stripped:
      rawArgs: '{"secret":"sk-123"}',
      rawOutput: 'file contents',
    });
    assert.ok(rec, `${ev} accepted`);
    assert.equal(rec.detail.rawArgs, undefined);
    assert.equal(rec.detail.rawOutput, undefined);
  }
  assert.equal(logged.length, 11);
});
