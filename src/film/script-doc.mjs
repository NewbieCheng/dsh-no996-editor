/**
 * `script.v1` — the structured plan one film is made from.
 *
 * A script is data, never code: the panel and the markdown export are produced by
 * fixed functions from the same JSON, so the same data always renders the same
 * bytes. That is what makes a script cheap to review, diff and hand to another
 * person — and it is why nothing here accepts raw HTML from a model.
 *
 * Files live beside the film at `scripts/<workId>.script.json`, with the two
 * rendered companions `scripts/<workId>.md` and `.html`.
 */

export const SCRIPT_SCHEMA_VERSION = 1;
export const SCRIPT_DIR = 'scripts';
export const SCRIPT_MAX_SHOTS = 200;
export const SCRIPT_MAX_BYTES = 256 * 1024;

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const MEDIA = /^[A-Za-z0-9_][A-Za-z0-9_./\- ]*$/;

const fail = (message, code = 'SCRIPT_INPUT') => Object.assign(new Error(message), { code });

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : undefined);

/** A media path must stay inside the project: relative, no `..`, no URL. */
export function isProjectRelativeMedia(value) {
  if (typeof value !== 'string' || !value || value.length > 300) return false;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value)) return false; // http:, data:, file:
  if (value.startsWith('/') || value.startsWith('\\')) return false;
  if (value.split(/[\\/]/).some(part => part === '..')) return false;
  return MEDIA.test(value);
}

/** `scripts/<workId>.script.json` and its rendered companions. */
export function scriptPaths(workId) {
  const slug = String(workId ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  if (!slug) throw fail('a work id is required');
  return {
    json: `${SCRIPT_DIR}/${slug}.script.json`,
    markdown: `${SCRIPT_DIR}/${slug}.md`,
    html: `${SCRIPT_DIR}/${slug}.html`,
  };
}

export function isScriptPath(value) {
  return typeof value === 'string' && /^scripts\/[A-Za-z0-9_-]{1,64}\.script\.json$/.test(value);
}

/**
 * Validate one shot. Order is kept; numbers must be unique and time must ascend,
 * because a script that contradicts itself is worse than no script.
 */
function normalizeShot(raw, index) {
  if (!raw || typeof raw !== 'object') throw fail(`第 ${index + 1} 个镜头不是一个对象`);
  const no = Number.isSafeInteger(raw.no) && raw.no > 0 ? raw.no : index + 1;
  const time = Array.isArray(raw.time) ? raw.time : [];
  const start = finite(time[0]);
  const end = finite(time[1]);
  if (start !== undefined && end !== undefined && !(end > start)) throw fail(`第 ${no} 个镜头的结束时间必须晚于开始时间`);
  const media = typeof raw.media === 'string' && raw.media.trim() ? raw.media.trim() : undefined;
  if (media !== undefined && !isProjectRelativeMedia(media)) throw fail(`第 ${no} 个镜头的素材必须用项目内的相对路径`);
  return {
    no,
    ...(start !== undefined && end !== undefined ? { time: [start, end] } : {}),
    shot: text(raw.shot, 80),
    action: text(raw.action, 500),
    onScreen: text(raw.onScreen, 300),
    vo: text(raw.vo, 500),
    sfx: text(raw.sfx, 200),
    ...(media ? { media } : {}),
  };
}

export function normalizeScript(raw) {
  if (!raw || typeof raw !== 'object') throw fail('剧本必须是一个对象');
  const version = raw.version === undefined ? SCRIPT_SCHEMA_VERSION : raw.version;
  if (version !== SCRIPT_SCHEMA_VERSION) throw fail(`不支持的剧本版本：${String(version).slice(0, 16)}`, 'SCRIPT_VERSION');
  const id = typeof raw.id === 'string' ? raw.id : '';
  if (!ID.test(id)) throw fail('剧本需要一个合法 id');
  const title = text(raw.title, 120);
  if (!title) throw fail('剧本需要一个标题');
  const shotsRaw = Array.isArray(raw.shots) ? raw.shots : [];
  if (shotsRaw.length > SCRIPT_MAX_SHOTS) throw fail(`镜头数超过上限 ${SCRIPT_MAX_SHOTS}`);
  const shots = shotsRaw.map(normalizeShot);
  const seen = new Set();
  for (const shot of shots) {
    if (seen.has(shot.no)) throw fail(`镜头编号重复：${shot.no}`);
    seen.add(shot.no);
  }
  shots.sort((a, b) => a.no - b.no);
  const style = raw.style && typeof raw.style === 'object'
    ? { kind: text(raw.style.kind, 60), refs: (Array.isArray(raw.style.refs) ? raw.style.refs : []).filter(item => typeof item === 'string').slice(0, 20).map(item => item.slice(0, 120)) }
    : undefined;
  const meta = raw.meta && typeof raw.meta === 'object'
    ? { workId: text(raw.meta.workId, 64) || undefined, updatedAt: text(raw.meta.updatedAt, 40) || undefined }
    : undefined;
  return {
    version: SCRIPT_SCHEMA_VERSION,
    id,
    title,
    ...(text(raw.logline, 300) ? { logline: text(raw.logline, 300) } : {}),
    ...(style ? { style } : {}),
    shots,
    ...(meta ? { meta } : {}),
  };
}

export function parseScript(raw) {
  let value = raw;
  if (typeof raw === 'string') {
    if (Buffer.byteLength(raw, 'utf8') > SCRIPT_MAX_BYTES) throw fail('剧本文件过大', 'SCRIPT_SIZE');
    try { value = JSON.parse(raw); } catch { throw fail('剧本不是合法 JSON', 'SCRIPT_JSON'); }
  }
  return normalizeScript(value);
}

const escapeCell = value => String(value ?? '').replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();

/** Deterministic Markdown: same data in, same bytes out. */
export function toMarkdown(raw) {
  const script = normalizeScript(raw);
  const lines = [`# ${script.title}`, ''];
  if (script.logline) lines.push(script.logline, '');
  if (script.style?.kind) lines.push(`风格：${script.style.kind}`, '');
  lines.push('| # | 时间 | 景别 | 画面 | 字幕 | 口播 | 音效 | 素材 |', '|---|---|---|---|---|---|---|---|');
  for (const shot of script.shots) {
    const time = shot.time ? `${shot.time[0]}–${shot.time[1]}s` : '';
    lines.push(`| ${shot.no} | ${escapeCell(time)} | ${escapeCell(shot.shot)} | ${escapeCell(shot.action)} | ${escapeCell(shot.onScreen)} | ${escapeCell(shot.vo)} | ${escapeCell(shot.sfx)} | ${escapeCell(shot.media)} |`);
  }
  lines.push('');
  return lines.join('\n');
}

const escapeHtml = value => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const SCRIPT_CSS = `
body{margin:0;padding:28px 32px;background:#0f1113;color:#e8eaed;font:14px/1.7 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
h1{font-size:22px;margin:0 0 6px;font-weight:650}
p.logline{margin:0 0 18px;color:#a8adb5}
p.style{margin:0 0 18px;color:#8f959d;font-size:12px}
table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;vertical-align:top;padding:8px 10px;border-bottom:1px solid #262b31}
th{color:#9aa0a6;font-weight:500;white-space:nowrap}
td.num{color:#7f868e;white-space:nowrap}
td.vo{color:#cfd4da}
code{background:#1b1f24;padding:1px 4px;border-radius:4px;font-size:12px}
`;

/** Deterministic HTML. Every value is escaped: a script can never inject markup. */
export function toHtml(raw) {
  const script = normalizeScript(raw);
  const rows = script.shots.map(shot => [
    '<tr>',
    `<td class="num">${shot.no}</td>`,
    `<td class="num">${shot.time ? `${escapeHtml(shot.time[0])}–${escapeHtml(shot.time[1])}s` : ''}</td>`,
    `<td>${escapeHtml(shot.shot)}</td>`,
    `<td>${escapeHtml(shot.action)}</td>`,
    `<td>${escapeHtml(shot.onScreen)}</td>`,
    `<td class="vo">${escapeHtml(shot.vo)}</td>`,
    `<td>${escapeHtml(shot.sfx)}</td>`,
    `<td>${shot.media ? `<code>${escapeHtml(shot.media)}</code>` : ''}</td>`,
    '</tr>',
  ].join('')).join('\n');
  return [
    '<!doctype html>',
    '<html lang="zh-CN"><head><meta charset="utf-8">',
    `<title>${escapeHtml(script.title)}</title>`,
    `<style>${SCRIPT_CSS}</style>`,
    '</head><body>',
    `<h1>${escapeHtml(script.title)}</h1>`,
    script.logline ? `<p class="logline">${escapeHtml(script.logline)}</p>` : '',
    script.style?.kind ? `<p class="style">风格：${escapeHtml(script.style.kind)}</p>` : '',
    '<table><thead><tr><th>#</th><th>时间</th><th>景别</th><th>画面</th><th>字幕</th><th>口播</th><th>音效</th><th>素材</th></tr></thead><tbody>',
    rows,
    '</tbody></table>',
    '</body></html>',
    '',
  ].filter(line => line !== '').join('\n');
}

/** Both rendered companions at once, so callers write them together. */
export function renderScript(raw) {
  return { markdown: toMarkdown(raw), html: toHtml(raw) };
}
