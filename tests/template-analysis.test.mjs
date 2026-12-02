import assert from 'node:assert/strict';
import test from 'node:test';
import { ANALYSIS_LIMITS, checkVideoLimits, normalizeDraft, suggestFromRecipe, suggestFromVideo } from '../src/film/template-analysis.mjs';
import { applySlotValues, normalizeRecipe, recipeProjectFiles } from '../src/film/template-recipe.mjs';

const a = 'a'.repeat(64);

function projectRecipe() {
  return normalizeRecipe({
    version: 2,
    id: 'saved-film',
    title: '我的成片',
    description: '商品讲解',
    canvas: { w: 1080, h: 1920, ratio: '9:16' },
    scenes: [
      { id: 'shot-01', title: '开场', duration: 3,
        html: '<main><h1 data-element-id="headline">{{headline}}</h1><img data-element-id="hero" src="assets/' + a + '.png"></main>',
        labels: { headline: '标题示例' }, assets: { ['assets/' + a + '.png']: 'assets/' + a + '.png' } },
      { id: 'shot-02', title: '片尾', duration: 2, html: '<main><h2 data-element-id="cta">{{cta}}</h2></main>', labels: { cta: '行动提示' }, assets: {} },
    ],
    assets: [{ path: 'assets/' + a + '.png', sha256: a, bytes: 8, kind: 'image' }],
    slots: [],
  });
}

test('a saved project becomes a template with slots taken from its real structure', () => {
  const draft = suggestFromRecipe(projectRecipe(), { title: '商品模板' });
  assert.equal(draft.kind, 'project');
  assert.equal(draft.sections[0].basis, 'observed');
  assert.deepEqual(draft.sections.map(section => section.role), ['hook', 'close']);
  assert.deepEqual(draft.recipe.slots.map(slot => [slot.kind, slot.elementId, slot.sceneId ?? null]), [
    ['text', 'headline', null],
    ['image', 'hero', 'shot-01'],
    ['text', 'cta', null],
  ]);
  assert.deepEqual(normalizeDraft(draft), draft);
  // The template can be used, and the original is untouched.
  const applied = applySlotValues(draft.recipe, { headline: '新标题' });
  assert.equal(applied.scenes[0].labels.headline, '新标题');
  assert.deepEqual(recipeProjectFiles(applied, { motionRuntime: '' }).get('pages/shot-01.html').includes('新标题'), true);
});

test('a finished video becomes an editable reconstruction that admits what it cannot recover', () => {
  const draft = suggestFromVideo({
    title: '口播成片', durationMs: 42000, width: 1080, height: 1920,
    cuts: [3000, 24000, 37000],
  });
  assert.equal(draft.kind, 'video');
  assert.equal(draft.canvas.ratio, '9:16');
  assert.equal(draft.sections.length, 4);
  assert.deepEqual(draft.sections.map(section => section.role), ['hook', 'body', 'body', 'close']);
  assert.deepEqual(draft.sections[0].sourceRangeMs, [0, 3000]);
  assert.equal(draft.sections.every(section => section.basis === 'inferred'), true);
  assert.ok(draft.notRecoverable.length >= 1);
  assert.ok(draft.recipe.scenes.every(scene => scene.html.includes('data-element-id')));
  assert.ok(draft.recipe.slots.some(slot => slot.kind === 'text'));
  // It compiles into a real project, not merely a paragraph of advice.
  const files = recipeProjectFiles(draft.recipe, { motionRuntime: 'window.Motion={};' });
  assert.ok(files.has('film.html'));
  assert.ok(files.has('pages/shot-01.html'));
  assert.match(files.get('pages/shot-01.html'), /开场标题|headline/);
});

test('video limits and impossible inputs are refused before analysis', () => {
  assert.throws(() => checkVideoLimits({ bytes: ANALYSIS_LIMITS.maxVideoBytes + 1 }), { code: 'RECIPE_VIDEO_TOO_LARGE' });
  assert.throws(() => checkVideoLimits({ durationMs: ANALYSIS_LIMITS.maxVideoMs + 1 }), { code: 'RECIPE_VIDEO_TOO_LONG' });
  assert.throws(() => checkVideoLimits({ bytes: 0 }), { code: 'RECIPE_VIDEO_EMPTY' });
  assert.throws(() => suggestFromVideo({ title: 'x', durationMs: 0 }), { code: 'RECIPE_VIDEO_EMPTY' });
  assert.doesNotThrow(() => suggestFromVideo({ title: 'x', durationMs: 1000, width: 1080, height: 1920 }));
});

test('many cuts stay within the section budget and drafts remain canonical', () => {
  const cuts = Array.from({ length: 40 }, (_, index) => (index + 1) * 5000);
  const draft = suggestFromVideo({ title: '长片', durationMs: 300000, cuts });
  assert.ok(draft.sections.length <= ANALYSIS_LIMITS.maxSections);
  assert.deepEqual(normalizeDraft(draft), draft);
  assert.throws(() => normalizeDraft({ ...draft, title: '   ' }), { code: 'RECIPE_DRAFT_INPUT' });
  assert.throws(() => normalizeDraft({ ...draft, sections: [] }), { code: 'RECIPE_DRAFT_INPUT' });
  assert.throws(() => normalizeDraft({ ...draft, sections: [...draft.sections, draft.sections[0]] }), { code: 'RECIPE_DRAFT_INPUT' });
});
