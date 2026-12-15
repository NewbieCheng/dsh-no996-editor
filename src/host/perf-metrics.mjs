/**
 * The numbers behind the performance page.
 *
 * This is a ring buffer, not telemetry: nothing leaves the machine, nothing is
 * written to disk, and the process keeps at most a few hundred samples. The point
 * is to answer one question — "why does the editing panel feel slow" — with the
 * four things that actually explain it: how long entering takes, how often the
 * page is rebuilt, what it costs while idle, and why it was rebuilt.
 */

const DEFAULT_LIMIT = 40;

const median = values => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};

/**
 * One metric with a bounded history. `record` ignores junk instead of throwing:
 * a performance probe must never break the thing it measures.
 */
export function createSeries({ limit = DEFAULT_LIMIT } = {}) {
  const samples = [];
  const counts = new Map();
  let startedAt = 0;
  return {
    record(value, { at, reason } = {}) {
      const ms = Number(value);
      if (!Number.isFinite(ms) || ms < 0 || ms > 60 * 60 * 1000) return false;
      samples.push({ ms: Math.round(ms), at: Number.isFinite(Number(at)) ? Number(at) : 0, ...(typeof reason === 'string' ? { reason: reason.slice(0, 40) } : {}) });
      if (samples.length > limit) samples.shift();
      if (typeof reason === 'string') counts.set(reason, (counts.get(reason) ?? 0) + 1);
      return true;
    },
    note(reason) {
      if (typeof reason === 'string' && reason) counts.set(reason, (counts.get(reason) ?? 0) + 1);
    },
    set startedAt(value) { startedAt = Number.isFinite(Number(value)) ? Number(value) : 0; },
    get startedAt() { return startedAt; },
    snapshot() {
      const values = samples.map(sample => sample.ms);
      return {
        count: samples.length,
        last: values.length ? values[values.length - 1] : 0,
        median: median(values),
        worst: values.length ? Math.max(...values) : 0,
        startedAt,
        samples: samples.slice(-20),
        reasons: [...counts].sort((a, b) => b[1] - a[1]).map(([reason, count]) => ({ reason, count })),
      };
    },
  };
}

/** Everything the performance page shows, in one snapshot. */
export function createPerfMetrics({ limit } = {}) {
  const enter = createSeries({ limit });       // 进入剪辑台的耗时
  const rebuild = createSeries({ limit });     // 页面重建（含原因）
  const exportTime = createSeries({ limit });  // 单条导出的耗时
  const resident = { samples: [], memoryMb: 0, callbacksPerSecond: 0 };

  return {
    enter,
    rebuild,
    exportTime,
    recordEnter(ms, meta) { return enter.record(ms, meta); },
    recordRebuild(ms, { reason } = {}) { return rebuild.record(ms, { reason }); },
    recordExport(ms, meta) { return exportTime.record(ms, meta); },
    /** Idle cost: how heavy the panel is while nobody does anything. */
    recordResident({ memoryMb, callbacksPerSecond } = {}) {
      const mb = Number(memoryMb);
      if (Number.isFinite(mb) && mb > 0) resident.memoryMb = Math.round(mb);
      const rate = Number(callbacksPerSecond);
      if (Number.isFinite(rate) && rate >= 0) resident.callbacksPerSecond = Math.round(rate);
      resident.samples.push({ at: Date.now(), memoryMb: resident.memoryMb, callbacksPerSecond: resident.callbacksPerSecond });
      if (resident.samples.length > 20) resident.samples.shift();
    },
    snapshot() {
      const entered = enter.snapshot();
      const rebuilt = rebuild.snapshot();
      const exported = exportTime.snapshot();
      return {
        enter: entered,
        rebuild: rebuilt,
        export: exported,
        resident: { memoryMb: resident.memoryMb, callbacksPerSecond: resident.callbacksPerSecond, samples: resident.samples.slice(-10) },
        // A dot, never a dialog: one number twice its own median is worth a look,
        // not an interruption in the middle of an edit.
        slow: {
          enter: entered.count >= 5 && entered.last > entered.median * 2,
          export: exported.count >= 3 && exported.last > exported.median * 2,
          resident: resident.callbacksPerSecond > 240,
        },
      };
    },
  };
}
