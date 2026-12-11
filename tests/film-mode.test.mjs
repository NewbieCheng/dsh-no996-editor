import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { defaultFilmMode, filmModeOptions, filmModeView, mergeFilmMode } from '../src/native/film-mode.mjs';
import { phaseOfWorkMode } from '../src/native/work-mode.mjs';
import { createFilmModeStore } from '../src/host/film-mode-store.mjs';
import { toolVisibleForWorkMode } from '../src/studio/tool-exposure.mjs';

// 原生会话的制片模式：默认自动、模式决定发送哪些工具、切模式要落盘。
// 这三条是这次改造的契约，任何一条回退都意味着"按钮在，行为不在"。

test('auto starts in the chat phase and keeps its own phase', () => {
  assert.deepEqual(
    { ...defaultFilmMode(), updatedAt: 0 },
    { mode: 'auto', effective: 'chat', autoExport: false, reason: '', updatedAt: 0 },
  );
  assert.equal(phaseOfWorkMode({ mode: 'auto', effective: 'design' }), 'design');
  assert.equal(phaseOfWorkMode({ mode: 'auto', effective: 'produce' }), 'produce');
});

test('a manual mode owns its phase, and batch plans in chat', () => {
  assert.equal(phaseOfWorkMode({ mode: 'design' }), 'design');
  assert.equal(phaseOfWorkMode({ mode: 'produce' }), 'produce');
  assert.equal(phaseOfWorkMode({ mode: 'chat' }), 'chat');
  assert.equal(phaseOfWorkMode({ mode: 'batch' }), 'chat', 'batch talks the scripts through before producing');
});

test('auto sends the core set, design and batch add planning, produce sends everything', () => {
  const names = ['no996_guide', 'no996_storyboard', 'no996_batch', 'no996_sfx'];
  const pick = state => names.filter(name => toolVisibleForWorkMode(name, state));
  assert.deepEqual(pick({ mode: 'auto', effective: 'chat' }), ['no996_guide']);
  assert.deepEqual(pick({ mode: 'chat' }), ['no996_guide']);
  assert.deepEqual(pick({ mode: 'auto', effective: 'design' }), ['no996_guide', 'no996_storyboard']);
  assert.deepEqual(pick({ mode: 'design' }), ['no996_guide', 'no996_storyboard']);
  assert.deepEqual(pick({ mode: 'batch' }), ['no996_guide', 'no996_storyboard', 'no996_batch'], 'batch needs its own confirmed dispatch tool');
  assert.deepEqual(pick({ mode: 'produce' }), names);
  assert.deepEqual(pick(undefined), names, 'unknown state never hides a tool');
});

test('switching to a manual mode fixes the phase and drops the old reason', () => {
  const base = mergeFilmMode({ mode: 'auto', effective: 'design', reason: '在拆分镜' }, { mode: 'batch' });
  assert.equal(base.mode, 'batch');
  assert.equal(base.effective, 'chat');
  assert.equal(base.reason, '');
  const manual = mergeFilmMode({ mode: 'auto' }, { mode: 'design' });
  assert.equal(manual.effective, 'design');
  const back = mergeFilmMode(manual, { mode: 'auto' });
  assert.equal(back.effective, 'chat', 'going back to auto starts from chat, not from the old manual phase');
});

test('auto may move its phase, and autoExport is independent of the mode', () => {
  const moved = mergeFilmMode({ mode: 'auto', effective: 'chat' }, { effective: 'produce', reason: '分镜已确认' });
  assert.equal(moved.mode, 'auto');
  assert.equal(moved.effective, 'produce');
  assert.equal(moved.reason, '分镜已确认');
  const exported = mergeFilmMode({ mode: 'produce', autoExport: false }, { autoExport: true });
  assert.equal(exported.autoExport, true);
  assert.equal(exported.mode, 'produce');
});

test('updatedAt always moves forward, even on two clicks in one millisecond', () => {
  const first = mergeFilmMode(undefined, { mode: 'chat' });
  const future = { ...first, updatedAt: Date.now() + 5000 };
  const second = mergeFilmMode(future, { mode: 'produce' });
  assert.ok(second.updatedAt > future.updatedAt, 'a later write must sort after the previous one');
});

test('the view and the menu come from one vocabulary', () => {
  const view = filmModeView({ mode: 'batch' });
  assert.equal(view.mode, 'batch');
  assert.equal(view.phase, 'chat');
  assert.match(view.label, /批量/);
  const ids = filmModeOptions().map(option => option.id);
  assert.equal(ids[0], 'auto');
  assert.deepEqual([...ids].sort(), ['auto', 'batch', 'chat', 'design', 'produce']);
});

test('the store is in-memory when no file is configured, and bounded', () => {
  const store = createFilmModeStore({ file: null, cap: 3 });
  assert.equal(store.get('s1'), undefined);
  store.set('s1', { mode: 'batch' });
  assert.equal(store.get('s1').mode, 'batch');
  store.set('s2', { mode: 'produce' }); store.set('s3', { mode: 'chat' }); store.set('s4', { mode: 'design' });
  assert.equal(store.size(), 3, 'the oldest entry is dropped, not the newest');
  assert.equal(store.get('s1'), undefined);
  assert.ok(store.get('s4'));
  assert.equal(store.clear('s4'), true);
  assert.equal(store.clear('s4'), false);
});

test('the store survives a restart through one small file', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'no996-film-mode-'));
  const file = join(dir, 'film-modes.json');
  try {
    const first = createFilmModeStore({ file });
    first.set('session-a', { mode: 'batch', autoExport: true });
    await first.flush();
    const written = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(written.sessions['session-a'].mode, 'batch');
    assert.equal(written.sessions['session-a'].autoExport, true);

    const second = createFilmModeStore({ file });
    assert.equal(second.get('session-a').mode, 'batch');
    assert.equal(second.get('missing'), undefined);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('a corrupt file reads as "no mode", never as an exception', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'no996-film-mode-'));
  const file = join(dir, 'film-modes.json');
  try {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(file, '{not json', 'utf8');
    const store = createFilmModeStore({ file });
    assert.equal(store.get('session-a'), undefined);
    store.set('session-a', { mode: 'design' });
    assert.equal(store.get('session-a').mode, 'design');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the preset gate reads the live projection, so switching preset on a session still works', async () => {
  const { FILM_PRESET, isFilmAgent, presetOfAgent } = await import('../src/native/film-mode.mjs');
  const withProjection = preset => ({
    session: {
      header: { agentPreset: 'some-other-preset' },
      projections: { faceOf: key => (key === 'agentPreset' ? { getSnapshot: () => preset } : undefined) },
    },
  });
  // A session can be switched to another preset mid-flight; the header keeps what
  // it was created with, so the header alone would leave the button in the wrong
  // place. The projection is what the client itself reads.
  assert.equal(presetOfAgent(withProjection(FILM_PRESET)), FILM_PRESET);
  assert.equal(isFilmAgent(withProjection(FILM_PRESET)), true);
  assert.equal(isFilmAgent(withProjection('some-other-preset')), false);
  // No projection available (older Host, or a plain object in a test): the header decides.
  assert.equal(presetOfAgent({ session: { header: { agentPreset: FILM_PRESET } } }), FILM_PRESET);
  assert.equal(isFilmAgent({ session: { header: { agentPreset: 'other' } } }), false);
  // Nothing at all is not the film preset — unknown surfaces stay quiet.
  assert.equal(presetOfAgent({}), undefined);
  assert.equal(isFilmAgent(undefined), false);
  // A projection that is not a string must not shadow the header.
  assert.equal(presetOfAgent({ session: { header: { agentPreset: FILM_PRESET }, projections: { faceOf: () => ({ getSnapshot: () => undefined }) } } }), FILM_PRESET);
});

test('/film-mode is registered on the agent context, and no996_mode covers film sessions', () => {
  const service = readFileSync(new URL('../src/native/dsh-native-agent-service.mjs', import.meta.url), 'utf8');
  // Per-agent registration is what keeps the command out of unrelated sessions'
  // slash menu; a global registration would offer it everywhere.
  assert.match(service, /agent\.ctx\?\.get\?\.\('commands'\)/, 'the command is registered on the agent context');
  assert.match(service, /name: 'film-mode'/, 'the command exists');
  assert.match(service, /WORK_MODES\.join\(' \/ '\)/, 'an unknown mode is answered, not thrown');

  const controller = readFileSync(new URL('../src/studio/studio-controller.mjs', import.meta.url), 'utf8');
  assert.match(controller, /const isModeSession = agent => isProjectAgent\(agent\) \|\| isFilmSessionAgent\(agent\)/,
    'the mode tool is visible in panel conversations and in film-preset ones');
  assert.match(controller, /isFilmSession: isFilmSessionAgent/, 'the tool reads the session store when there is no panel binding');
});
