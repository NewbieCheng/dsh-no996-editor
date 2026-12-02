import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createPreferencesStore, onboardingCopy, productMeta } from '../src/host/preferences.mjs';

test('preferences default, persist, and sanitize', async () => {
  const home = await mkdtemp(join(tmpdir(), 'nof-prefs-'));
  const store = createPreferencesStore({ home });
  assert.deepEqual(await store.get(), {
    onboardingCompleted: false,
    defaultTemplateId: '',
    customRatio: '16:9',
    customSeconds: 30,
    customLanguage: '中文',
    lastProjectId: '',
    cachedAvailablePoints: null,
    cachedPointsBalance: null,
    cachedPeriodPointsBalance: null,
    cachedExpertPointsBalance: null,
    cachedPeriodExpiresAt: '',
    cachedBalanceAt: '',
    logRetentionDays: 14,
    asrChoice: 'unset',
    searchSource: 'dsh',
    visionUpgradeNoticeDismissed: '',
    templateMarket: { url: '', refreshedAt: '', items: [] },
    no996UpdateVersion: '',
  });
  const saved = await store.set({
    onboardingCompleted: true,
    defaultTemplateId: 'paper-texture',
    lastProjectId: 'proj_abcdef',
    cachedAvailablePoints: 1200,
    cachedPointsBalance: 1000,
    cachedPeriodPointsBalance: 200,
    cachedExpertPointsBalance: 0,
    cachedBalanceAt: '2026-11-12T00:00:00.000Z',
  });
  assert.equal(saved.onboardingCompleted, true);
  assert.equal(saved.defaultTemplateId, 'paper-texture');
  assert.equal(saved.lastProjectId, 'proj_abcdef');
  assert.equal(saved.cachedAvailablePoints, 1200);
  assert.equal(saved.cachedPeriodPointsBalance, 200);
  const disk = JSON.parse(await readFile(store.file, 'utf8'));
  assert.equal(disk.onboardingCompleted, true);
  assert.equal(disk.cachedAvailablePoints, 1200);
  const again = createPreferencesStore({ home });
  assert.deepEqual(await again.get(), saved);
  await assert.rejects(() => store.set({ defaultTemplateId: '../evil' }), /无效模板/);
  await assert.rejects(() => store.set({ cachedAvailablePoints: -1 }), /无效积分缓存/);
  await store.set({ no996UpdateVersion: '0.22.0' });
  assert.equal((await createPreferencesStore({ home }).get()).no996UpdateVersion, '0.22.0');
  await store.set({ templateMarket: { url: 'https://user:secret@market.test/index.json', items: [] } });
  assert.equal((await store.get()).templateMarket.url, '');
});

test('balance cache helpers match 清流 available = permanent + period', async () => {
  const { balanceCachePatch, balanceFromPrefs, clearBalanceCachePatch } = await import('../src/host/preferences.mjs');
  const patch = balanceCachePatch({
    points_balance: 100,
    period_points_balance: 50,
    expert_points_balance: 3,
    available_points: 150,
    period_expires_at: '2026-12-01T00:00:00.000Z',
  });
  assert.equal(patch.cachedAvailablePoints, 150);
  assert.equal(patch.cachedPointsBalance, 100);
  assert.equal(patch.cachedPeriodPointsBalance, 50);
  const view = balanceFromPrefs({ ...patch });
  assert.equal(view.available_points, 150);
  assert.equal(view.expert_points_balance, 3);
  const cleared = clearBalanceCachePatch();
  assert.equal(cleared.cachedAvailablePoints, null);
  assert.equal(cleared.cachedBalanceAt, '');
});

test('product catalog and onboarding copy cover the built-in templates plus blank', () => {
  for (const id of ['vibe-explainer', 'paper-texture', 'sketchnote', 'motion-styles', 'popup-book', 'popup-book-original', 'custom']) {
    const meta = productMeta(id);
    assert.ok(meta?.productTitle);
    assert.match(meta.productBlurb, /适合|首推/);
    assert.doesNotMatch(meta.productBlurb, /DrawAI|film\.html|知识大赏/);
    const copy = onboardingCopy(id);
    assert.ok(copy.title.includes('AI 剪辑员工'));
    assert.ok(copy.steps.length >= 3);
    assert.match(copy.uploadHint, /对话框/);
  }
  assert.equal(productMeta('replica-film'), null);
  assert.equal(productMeta('nope'), null);
  assert.doesNotMatch(onboardingCopy('custom').steps.join('\n'), /知识大赏/);
});
