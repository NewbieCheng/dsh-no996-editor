import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { readFilmFile } from '../vendor/film-doc.mjs';
import { createOfflineTemplateProject, listOfflineTemplates } from '../src/official/offline-pack-templates.mjs';

const root = fileURLToPath(new URL('../vendor/openfilm-offline-library/', import.meta.url));

test('all asset-pack templates create independent editable projects', async t => {
  const parentDir = await mkdtemp(join(tmpdir(), 'no996-pack-templates-'));
  t.after(() => rm(parentDir, { recursive: true, force: true }));
  const items = await listOfflineTemplates(root);
  assert.equal(items.length, 14);
  assert.equal(new Set(items.map(item => item.id)).size, items.length);
  for (const item of items) {
    const result = await createOfflineTemplateProject({ id: item.id, root, parentDir, register: async path => {
      const { doc } = readFilmFile(await readFile(join(path, 'film.html'), 'utf8'));
      assert.ok(doc?.tracks?.some(track => track.clips.length), item.id);
      return { id: item.id };
    } });
    assert.equal(result.projectId, item.id);
  }
  await assert.rejects(createOfflineTemplateProject({ id: 'templates/../../elsewhere', root, parentDir, register: () => assert.fail('unsafe template registered') }), /unavailable/);
});
