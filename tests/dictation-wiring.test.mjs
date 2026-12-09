import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// 语音输入（第 5 项）：0.27 的接线在 0.5.5 升级时整段丢失——App 里没有按钮、没有状态机，
// i18n 里连 dictation.* 键都不存在，所以「对话框底部有语音」这件事在本机彻底消失了。
// 这里盯住三半：壳里的按钮与状态机、五语文案、以及宿主（DSH 面板）真的能转写。
const root = fileURLToPath(new URL('..', import.meta.url));
const read = (path) => readFileSync(`${root}${path}`, 'utf8');

const series = JSON.parse(read('patches/series.json'));
const patchFor = (suffix) => {
  const entry = series.patches.find((item) => item.source.endsWith(suffix));
  assert.ok(entry, `missing patch entry for ${suffix}`);
  return read(`patches/${entry.file}`);
};

test('the composer has a mic button wired to the dictation state machine', () => {
  const app = patchFor('apps/desktop/chat/src/App.tsx');
  assert.match(app, /\+import \{ MicRecorderError, ParentCaptureMissing, startMicRecorder, startParentRecorder/, 'the recorder libs are imported');
  assert.match(app, /^\+import \{ DictationWaveform \}/m);
  assert.match(app, /^\+import \{ DictationNoticeToast \}/m);
  assert.match(app, /const \[dictationPhase, setDictationPhase\]/);
  assert.match(app, /const toggleDictation = React\.useCallback/, 'the toggle exists');
  assert.match(app, /nativeAsr\.transcribeDictation\(\{ audioBase64/, 'it asks the host to transcribe');
  assert.match(app, /startParentRecorder\(/, 'capture runs in the DSH frame that owns the microphone');
  assert.match(app, /instanceof ParentCaptureMissing/, 'and falls back to this frame when no host answers');
  assert.match(app, /appendDictation\(res\.text\)/, 'the text lands where the caret is');
  // the button itself: mic when idle, square while recording, spinner while transcribing
  assert.match(app, /aria-label=\{dictationPhase === 'recording' \? t\('dictation\.stop'\) : t\('dictation\.start'\)\}/);
  assert.match(app, /<DictationWaveform phase=\{dictationPhase\}/);
  assert.match(app, /<DictationNoticeToast/);
});

test('every locale says what the mic does, and why it refused', () => {
  for (const locale of ['zh-CN', 'en-US']) {
    const file = read(`.dev/upgrade-055/apps/desktop/chat/src/i18n/locales/${locale}.ts`);
    for (const key of ['start:', 'stop:', 'recognizing:', 'noSpeech:', 'micDenied:', 'missingModel:']) {
      assert.ok(file.includes(key), `${locale} carries ${key}`);
    }
  }
  // the other three keep English through the fallback (0.27 shipped it that way too)
  for (const locale of ['es', 'ja', 'ko']) {
    const file = read(`.dev/upgrade-055/apps/desktop/chat/src/i18n/locales/${locale}.ts`);
    assert.doesNotMatch(file, /dictation: \{/, `${locale} must not carry a half-translated block`);
  }
});

test('the host side of dictation is reachable from the shell', () => {
  const facade = read('src/official/official-facade.mjs');
  assert.match(facade, /'dictation:transcribe'/, 'the RPC is allowed');
  assert.match(facade, /transcribeDictation:/, 'and exposed as openfilmNative.asr.transcribeDictation');
  assert.match(facade, /choiceGet:/, 'the shell can ask which ASR is configured');
  const controller = read('src/studio/studio-controller.mjs');
  assert.match(controller, /channel === 'dictation:transcribe'/, 'the studio bridge answers it');
});
