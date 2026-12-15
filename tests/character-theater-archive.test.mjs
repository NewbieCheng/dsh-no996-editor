import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createCharacterTheaterProject, CHARACTER_TITLE_TARGET, overrideTimelineTitle } from '../src/film/runtime-timeline.mjs';
import { readFilmFile } from '../vendor/film-doc.mjs';
import { test } from 'node:test';
import { adaptLocalCharacterTheater, CHARACTER_PAGE, inspectCharacterTheaterArchive, CHARACTER_THEATER_TITLE_ID } from '../src/film/character-theater-archive.mjs';

test('never treats unknown bytes or manifest identity as authority to run a template', () => {
  const fake = Buffer.from(JSON.stringify({ id: 'runtime-adunext-character-theater' }));
  assert.throws(() => inspectCharacterTheaterArchive(fake), { code: 'MOTION_RUNTIME_UNREVIEWED' });
  assert.throws(() => inspectCharacterTheaterArchive('not bytes'), { code: 'MOTION_RUNTIME_INVALID' });
});

test('reads only metadata from the supplied real sample and rejects tampering', { skip: !process.env.NO996_CHARACTER_SAMPLE }, async () => {
  const bytes = await readFile(process.env.NO996_CHARACTER_SAMPLE);
  const meta = inspectCharacterTheaterArchive(bytes);
  assert.equal(meta.id, 'runtime-adunext-character-theater');
  assert.deepEqual(meta.title, { id: CHARACTER_THEATER_TITLE_ID, maxLength: 6, defaultValue: '随便做点什么' });
  assert.equal(meta.width, 1920);
  assert.equal(meta.hasBundledAudio, false);
  assert.throws(() => adaptLocalCharacterTheater(bytes), { code: 'MOTION_RUNTIME_CONSENT_REQUIRED' });
  const { files } = adaptLocalCharacterTheater(bytes, { allowLocalRenderer: true });
  assert.equal(files.size, 25);
  assert.match(files.get(CHARACTER_PAGE).toString(), /Content-Security-Policy/);
  assert.match(files.get('character-theater/openfilm-frame.js').toString(), /frameReadsOverrides: true/);
  assert.ok(!files.has('character-theater/index.html'));
  const tampered = Buffer.from(bytes);
  tampered[100] ^= 1;
  assert.throws(() => inspectCharacterTheaterArchive(tampered), { code: 'MOTION_RUNTIME_UNREVIEWED' });
});

test('writes a native 3 second excerpt only after consent, preserving title overrides in film.html', { skip: !process.env.NO996_CHARACTER_SAMPLE }, async t => {
  const parentDir = await mkdtemp(join(tmpdir(), 'no996-char-'));
  t.after(() => rm(parentDir, { recursive: true, force: true }));
  const bytes = await readFile(process.env.NO996_CHARACTER_SAMPLE);
  const createProject = async path => ({ id: 'verified', path });
  await assert.rejects(createCharacterTheaterProject({ bytes, parentDir, createProject }), { code: 'MOTION_RUNTIME_CONSENT_REQUIRED' });
  assert.deepEqual(await readdir(parentDir), []);
  const result = await createCharacterTheaterProject({ bytes, parentDir, createProject, allowLocalRenderer: true });
  const source = await readFile(join(result.path, 'film.html'), 'utf8');
  const { problems, doc } = readFilmFile(overrideTimelineTitle(source, CHARACTER_TITLE_TARGET, '需求又改了'));
  assert.deepEqual(problems, []);
  assert.deepEqual(doc.tracks[0].clips[0].time, [0, 3]);
  assert.deepEqual(doc.tracks[0].clips[0].overrides, [{ at: '#motion-title', text: '需求又改了' }]);
});
