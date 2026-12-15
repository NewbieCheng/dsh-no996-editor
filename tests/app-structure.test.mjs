import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 这一轮重放脚本曾把 App.tsx 插入两遍（两个 LiveConversation、3496 行），靠 tsc 才发现。
// 这些断言盯住"结构只有一份"：以后再被脚本重复插入，测试立刻红，而不是等用户看到白屏。
const root = fileURLToPath(new URL('..', import.meta.url));
const source = readFileSync(`${root}.dev/upgrade-055/apps/desktop/chat/src/App.tsx`, 'utf8');

const count = (needle) => source.split(needle).length - 1;

test('the chat app declares each component exactly once', () => {
  for (const declaration of [
    'export function App(',
    'function ChatPane(',
    'function LiveConversation(',
    'const noPlacementChange',
    'const EDITING_REQUEST =',
  ]) {
    assert.equal(count(declaration), 1, `${declaration} must appear once`);
  }
});

test('each composer customization is present once, not spliced twice', () => {
  for (const needle of [
    'const toggleDictation = React.useCallback',
    'const [dictationPhase, setDictationPhase]',
    '<DictationWaveform phase={dictationPhase}',
    '<DictationNoticeToast',
    'sessionScope={{ projectId: projectKey, conversation: sessionId }}',
    'const canSend = followUpFilled && chatRestored && online && !requested;',
    'const timer = window.setInterval(check, 10000);',
  ]) {
    assert.equal(count(needle), 1, `${needle} must appear once`);
  }
  // two Waveforms would mean the editor was wrapped twice (the 2026-12-09 damage)
  assert.equal(count('<DictationWaveform phase={dictationPhase}'), 1);
});
