import assert from 'node:assert/strict';
import test from 'node:test';
import { createPerfMetrics, createSeries } from '../src/host/perf-metrics.mjs';

test('a series keeps a bounded history and reports median and worst', () => {
  const series = createSeries({ limit: 3 });
  for (const ms of [100, 300, 200, 500]) series.record(ms);
  const snapshot = series.snapshot();
  assert.equal(snapshot.count, 3, 'older samples fall out of the ring');
  assert.equal(snapshot.median, 300);
  assert.equal(snapshot.worst, 500);
  assert.equal(snapshot.last, 500);
});

test('a junk sample is dropped instead of breaking the caller', () => {
  const series = createSeries();
  assert.equal(series.record(NaN), false);
  assert.equal(series.record(-5), false);
  assert.equal(series.record('abc'), false);
  assert.equal(series.record(undefined), false);
  assert.equal(series.snapshot().count, 0);
  assert.equal(series.record(12.6), true);
  assert.equal(series.snapshot().last, 13, 'milliseconds are rounded');
});

test('rebuild reasons are counted, most frequent first', () => {
  const series = createSeries();
  series.record(900, { reason: 'mode-switch' });
  series.record(950, { reason: 'project-switch' });
  series.record(1000, { reason: 'mode-switch' });
  const reasons = series.snapshot().reasons;
  assert.deepEqual(reasons[0], { reason: 'mode-switch', count: 2 });
  assert.equal(reasons.length, 2);
});

test('the snapshot carries the four explanations and shows a dot, not a dialog', () => {
  const perf = createPerfMetrics();
  for (const ms of [400, 420, 380, 410, 900]) perf.recordEnter(ms);
  for (let i = 0; i < 4; i++) perf.recordRebuild(800 + i, { reason: 'mode-switch' });
  for (const ms of [2000, 2100, 5000]) perf.recordExport(ms);
  perf.recordResident({ memoryMb: 320.4, callbacksPerSecond: 260 });

  const snapshot = perf.snapshot();
  assert.equal(snapshot.enter.count, 5);
  assert.equal(snapshot.rebuild.reasons[0].reason, 'mode-switch');
  assert.equal(snapshot.export.count, 3);
  assert.equal(snapshot.resident.memoryMb, 320);
  assert.equal(snapshot.slow.enter, true, 'the last entry is more than twice the median');
  assert.equal(snapshot.slow.export, true);
  assert.equal(snapshot.slow.resident, true);
  assert.equal('dialog' in snapshot, false, 'nothing here can pop up by itself');
});

test('a quiet run lights nothing up', () => {
  const perf = createPerfMetrics();
  perf.recordEnter(400);
  perf.recordEnter(410);
  perf.recordResident({ memoryMb: 300, callbacksPerSecond: 20 });
  const snapshot = perf.snapshot();
  assert.deepEqual(snapshot.slow, { enter: false, export: false, resident: false });
});
