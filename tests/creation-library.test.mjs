import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createCreationLibrary } from '../src/host/creation-library.mjs';
import { selectedSkillContext, skillListing } from '../src/native/film-skill-selection.mjs';

async function setup(t) {
  const dir = await mkdtemp(join(tmpdir(), 'video-creation-library-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'library.json');
  return { file, library: createCreationLibrary(file) };
}
const entry = { title: '色彩', kind: 'skill', body: '只调整本片色调。' };

test('imported skills are off by default and project scope is enforced', async t => {
  const { file, library } = await setup(t);
  const [saved] = await library.save({ ...entry, projectId: 'film-a' });
  assert.deepEqual(await library.forProject('film-a'), []);
  await library.save({ ...saved, enabled: true });
  const reopened = createCreationLibrary(file);
  const scoped = await reopened.forProject('film-a');
  assert.equal(scoped.length, 1);
  assert.deepEqual(await reopened.forProject('film-b'), []);
  assert.equal(skillListing({ preset: [], installed: [] }, scoped).openfilm[0].title, '技能 · 色彩');
  assert.equal(await selectedSkillContext('not-used', [], undefined, scoped), '');
  assert.match(await selectedSkillContext('not-used', [scoped[0].id], undefined, scoped), /只调整本片色调/);
  await reopened.save({ ...saved, enabled: true, body: '更新了' });
  await assert.rejects(selectedSkillContext('not-used', [scoped[0].id], undefined, await reopened.forProject('film-a')), { code: 'OFFICIAL_SKILL_UNAVAILABLE' });
});

test('only one explicit project default prompt is loaded for an unadorned turn; it can be disabled', async t => {
  const { library } = await setup(t);
  const defaults = { kind: 'prompt', title: '字幕', body: '字幕最多两行。', projectId: 'film-a', enabled: true, projectDefault: true };
  assert.throws(() => library.save({ ...defaults, projectId: '' }), { code: 'CREATION_LIBRARY_INPUT' });
  assert.throws(() => library.save({ ...defaults, kind: 'skill' }), { code: 'CREATION_LIBRARY_INPUT' });
  const [saved] = await library.save(defaults);
  await assert.rejects(library.save({ ...defaults, title: '另一个' }), { code: 'CREATION_LIBRARY_INPUT' });
  assert.match(await selectedSkillContext('', undefined, undefined, await library.forProject('film-a')), /默认|Project default creative prompt: .*字幕/);
  assert.equal(await selectedSkillContext('', undefined, undefined, await library.forProject('film-b')), '');
  await library.save({ ...saved, enabled: false });
  assert.equal(await selectedSkillContext('', undefined, undefined, await library.forProject('film-a')), '');
  await library.remove(saved.id);
  assert.deepEqual(await library.list(), []);
});

test('remote sources and executable attachments are not part of the local library', async t => {
  const { library } = await setup(t);
  assert.throws(() => library.save({ ...entry, body: 'a\u0000b' }), { code: 'CREATION_LIBRARY_INPUT' });
  const [saved] = await library.save({ ...entry, enabled: true, source: 'remote', scripts: ['x.js'], body: '```sh\nexample\n```' });
  assert.equal(saved.source, 'local-document');
  assert.equal(saved.scripts, undefined);
  assert.equal((await library.forProject('film-a'))[0].load(), saved.body);
});
