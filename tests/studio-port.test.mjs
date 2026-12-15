import assert from 'node:assert/strict';
import test from 'node:test';
import { createStudioBatchPort } from '../src/batch/studio-port.mjs';

const film = { stage: { w: 1080, h: 1920 }, tracks: [{ clips: [] }] };

function port(handler, { verify = async id => ({ projectId: id, path: 'D:/films/demo' }) } = {}) {
  const calls = [];
  const http = {
    async get(path) { calls.push(['GET', path]); return handler('GET', path, null); },
    async post(path, options) { calls.push(['POST', path, options?.body]); return handler('POST', path, options?.body); },
  };
  return { port: createStudioBatchPort({ http, verifyProject: verify }), calls };
}

test('the film a batch starts from is the project film the editor reads', async () => {
  const { port: studio, calls } = port(() => ({ rev: 'abcdef1234567890', value: film, doc: { tracks: [] } }));
  const read = await studio.readFilm('proj123');
  assert.equal(read.rev, 'abcdef1234567890');
  assert.equal(read.value, film);
  assert.deepEqual(calls, [['GET', '/api/projects/proj123']]);
});

test('a project without a film is the documented refusal, not an empty work', async () => {
  const missing = port(() => ({ rev: 'x', filmMissing: true })).port;
  await assert.rejects(missing.readFilm('proj123'), error => error.code === 'BATCH_NO_TEMPLATE');
  const empty = port(() => ({ rev: 'x' })).port;
  await assert.rejects(empty.readFilm('proj123'), error => error.code === 'BATCH_NO_TEMPLATE');
});

test('a part film is written through the film plugin and its folder comes back', async () => {
  const { port: studio, calls } = port((method, path) => {
    if (path.endsWith('/films')) return { folder: 'parts/work-a' };
    return { project: { id: 'partproj1', path: 'D:/films/demo/parts/work-a' } };
  });
  const created = await studio.createPart('proj123', { name: 'work-a', film });
  assert.deepEqual(created, { folder: 'parts/work-a' });
  assert.equal(calls[0][1], '/api/plugins/film/projects/proj123/films');
  assert.deepEqual(calls[0][2], { name: 'work-a', film });
});

test('opening a part returns the project its editor and exporter address', async () => {
  const { port: studio, calls } = port(() => ({ project: { id: 'partproj1', path: 'D:/films/demo/parts/work-a' } }));
  const opened = await studio.openPart('proj123', 'parts/work-a');
  assert.deepEqual(opened, { projectId: 'partproj1', path: 'D:/films/demo/parts/work-a' });
  assert.equal(calls[0][1], '/api/plugins/film/projects/proj123/films/open');
  assert.deepEqual(calls[0][2], { folder: 'parts/work-a' });
});

test('a part folder that is not under parts/ is refused before reaching Studio', async () => {
  const { port: studio, calls } = port(() => ({ project: { id: 'x' } }));
  await assert.rejects(studio.openPart('proj123', 'covers/a'), error => error.code === 'BATCH_STUDIO_INPUT');
  await assert.rejects(studio.openPart('proj123', 'parts/../escape'), error => error.code === 'BATCH_STUDIO_INPUT');
  await assert.rejects(studio.createPart('proj123', { name: 'a', film: {} }), error => error.code === 'BATCH_STUDIO_FILM');
  assert.equal(calls.length, 0);
});

test('a plugin reply without a project id is a failure, not a guessed project', async () => {
  const { port: studio } = port(() => ({ project: {} }));
  await assert.rejects(studio.openPart('proj123', 'parts/work-a'), error => error.code === 'BATCH_PART_UNOPENED');
  const noFolder = port(() => ({})).port;
  await assert.rejects(noFolder.createPart('proj123', { name: 'a', film }), error => error.code === 'BATCH_STUDIO_PART');
});

test('A21: never register an unrelated returned path, outer project or swapped part identity', async () => {
  for (const project of [
    { id: 'partproj1', path: 'D:/films/other/parts/work-a' },
    { id: 'proj123', path: 'D:/films/demo/parts/work-a' },
    { id: 'partproj2', path: 'D:/films/demo/parts/work-a' },
  ]) {
    const { port: studio } = port(() => ({ project }));
    await assert.rejects(studio.openPart('proj123', 'parts/work-a', 'partproj1'), { code: 'BATCH_PART_UNOPENED' });
  }
});

test('the Host project check is the one that decides, and a bad id never reaches it', async () => {
  let verified = 0;
  const { port: studio } = port(() => ({ project: { id: 'p' } }), { verify: async id => { verified += 1; return { projectId: id, path: 'D:/films/demo' }; } });
  await studio.verifyProject('proj123');
  assert.equal(verified, 1);
  await assert.rejects(studio.verifyProject('../etc'), error => error.code === 'BATCH_STUDIO_INPUT');
  assert.equal(verified, 1);
  const refused = port(() => ({}), { verify: async () => { throw new Error('Project unavailable'); } }).port;
  await assert.rejects(refused.verifyProject('proj123'), /Project unavailable/);
});
