import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { apply as applySkills } from '../src/native/openfilm-skills.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('openfilm-skills plugin registers only this package skills and disposes them cleanly', () => {
  const registered = [];
  const disposed = [];
  const ctx = {
    skills: {
      register(skill) {
        registered.push(skill);
        return () => disposed.push(skill.name);
      },
    },
  };

  const dispose = applySkills(ctx);
  assert.deepEqual(
    registered.map(item => item.name).sort(),
    ['openfilm-director', 'openfilm-editing', 'openfilm-motion', 'openfilm-vibe-craft'],
  );
  for (const item of registered) {
    assert.ok(item.description.length > 0);
    assert.ok(item.content.length > 0);
    assert.equal(item.resourceBase?.kind, 'directory');
  }
  dispose();
  assert.equal(disposed.length, 4);
});

test('the bundle keeps one video preset with its original ID and bundled skill provider', () => {
  const yaml = readFileSync(join(ROOT, 'cordis.patch.yml'), 'utf8');
  assert.equal([...yaml.matchAll(/name: '@deepseek-ai\/dsh-agent-preset'/g)].length, 1);
  assert.match(yaml, /^ {8}id: openfilm-video-editing\r?\n {8}name: 不加班剪辑\r?$/m);
  assert.match(yaml, /@deepseek-ai\/dsh-persona/);
  assert.match(yaml, /剪辑与动效搭档/);
  assert.match(yaml, /projectRootMarkers:/);
  assert.match(yaml, /- \.film/);
  assert.match(yaml, /- film\.html/);
  assert.match(yaml, /includeDefaultRoots: false/);
  const { name } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  assert.ok(yaml.includes(`name: '${name}/openfilm-skills'`));
  assert.ok(yaml.includes(`name: '${name}/openfilm-prompt'`));
});
