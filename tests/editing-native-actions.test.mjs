import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createSessionTrash } from '../src/editing-runtime/session-trash.mjs';
import { officialModelOptions } from '../src/official/official-model-catalog.mjs';

test('the model picker shows each model last name, not its provider or parent group', () => {
  const { option } = officialModelOptions({
    groups: [
      { id: 'dsh-opencode-go', name: 'dsh-opencode-go', models: [{ id: 'alpha', name: 'DeepSeek V4' }, { id: 'beta', name: 'Kimi K2' }] },
      { id: 'other', name: '上级供应商', models: [{ id: 'alpha', name: 'DeepSeek V4' }] },
    ],
    default: { provider: 'dsh-opencode-go', model: 'alpha' },
  });
  assert.deepEqual(option.options.map(item => item.name), ['DeepSeek V4', 'Kimi K2', 'DeepSeek V4']);
  assert.equal(option.options.some(item => item.name.includes('dsh-opencode-go') || item.name.includes('上级供应商')), false);
  assert.equal(option.options.length, 3, 'same-named models from different providers remain distinct choices');
  assert.equal(option.currentValue, option.options[0].value);
});

test('deleting one conversation moves only its own session folder and projection cache to the worker recycle bin', async () => {
  const root = await mkdtemp(join(tmpdir(), 'openfilm-session-trash-'));
  try {
    const target = 'session-11111111-2222-3333-4444-555555555555';
    const keep = 'session-aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const projectDir = join(root, 'sessions', 'encoded-project');
    await mkdir(join(projectDir, target), { recursive: true });
    await mkdir(join(projectDir, keep), { recursive: true });
    await writeFile(join(projectDir, target, 'session.v4.jsonl.zstd'), 'target-log');
    await writeFile(join(projectDir, keep, 'session.v4.jsonl.zstd'), 'keep-log');
    const cacheDir = join(root, 'storages', 'session_projcache', 'sessions');
    await mkdir(cacheDir, { recursive: true });
    await writeFile(join(cacheDir, `${target}.json`), '{"target":true}');
    await writeFile(join(cacheDir, `${keep}.json`), '{"keep":true}');
    await mkdir(join(root, 'projects', 'demo'), { recursive: true });
    await writeFile(join(root, 'projects', 'demo', 'film.html'), 'untouched project');
    const discard = createSessionTrash({ dshHome: root, now: () => 123456 });
    const result = await discard(target);
    assert.equal(result.moved, 2);
    assert.match(result.trashPath, /session-trash/);
    const files = await readdir(join(result.trashPath, 'sessions', 'encoded-project', target));
    assert.deepEqual(files, ['session.v4.jsonl.zstd']);
    assert.equal(await readFile(join(result.trashPath, 'sessions', 'encoded-project', target, 'session.v4.jsonl.zstd'), 'utf8'), 'target-log');
    assert.equal(await readFile(join(result.trashPath, 'storages', 'session_projcache', 'sessions', `${target}.json`), 'utf8'), '{"target":true}');
    assert.equal(await readFile(join(projectDir, keep, 'session.v4.jsonl.zstd'), 'utf8'), 'keep-log');
    assert.equal(await readFile(join(cacheDir, `${keep}.json`), 'utf8'), '{"keep":true}');
    assert.equal(await readFile(join(root, 'projects', 'demo', 'film.html'), 'utf8'), 'untouched project');
    await assert.rejects(discard('latest'), error => error.code === 'SESSION_INPUT');
    await assert.rejects(discard('session-x'), error => error.code === 'SESSION_INPUT');
    // A missing conversation is a harmless no-op, never a broad directory deletion.
    assert.deepEqual(await discard('session-99999999-2222-3333-4444-ffffffffffff'), { moved: 0, trashPath: null });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
