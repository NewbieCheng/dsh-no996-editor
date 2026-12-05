import { createHash } from 'node:crypto';
import { writeZip } from '../../../src/film/recipe-zip.mjs';

export const red = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a9ioAAAAASUVORK5CYII=', 'base64');
export const blue = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGNgYPgPAAEDAQAIicLsAAAAAElFTkSuQmCC', 'base64');
export const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const json = (name, data) => ({ name, bytes: Buffer.from(JSON.stringify(data)) });

// Synthetic: no real template, receipt, key, network address or executable.
export function motionGitZip({ manifest = {}, schema, inventory, extra = [] } = {}) {
  return writeZip([
    json('motion.json', {
      format: 'motiongit-template', specVersion: '0.1.0-draft.1',
      template: { id: 'example-template', name: 'MotionGit example', version: '1.0.0' },
      license: { id: 'CC0-1.0' }, output: { width: 1080, height: 1920, durationSeconds: 12 },
      parameters: { schema: 'params.schema.json', defaultPreset: 'presets/demo.json' },
      assets: { manifest: 'asset-manifest.json' }, ...manifest,
    }),
    json('params.schema.json', schema ?? { type: 'object', properties: {
      copy: { type: 'object', properties: { headline: { type: 'string', title: 'Headline' } } },
      media: { type: 'object', properties: { poster: { type: 'string' }, secondary: { type: 'string' }, private: { type: 'string' } } },
    } }),
    json('presets/demo.json', { copy: { headline: 'Demo headline' }, media: { poster: 'assets/red.png', secondary: 'assets/blue.png', private: 'assets/private.png' } }),
    json('asset-manifest.json', { assets: inventory ?? [
      { path: 'assets/red.png', license: 'CC0-1.0', sha256: hash(red) },
      { path: 'assets/blue.png', license: 'CC0-1.0', sha256: hash(blue) },
      { path: 'assets/private.png', license: 'not-for-redistribution' },
    ] }),
    { name: 'assets/red.png', bytes: red }, { name: 'assets/blue.png', bytes: blue }, { name: 'assets/private.png', bytes: red }, ...extra,
  ]);
}
