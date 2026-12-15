// Legacy filename. The installed product records template provenance only.
// It never creates, edits or removes any template block in a project's AGENTS.md.
import { mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export const TEMPLATES_FILE = join('.film', 'templates.json');
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const validIds = ids => [...new Set((Array.isArray(ids) ? ids : []).filter(id => typeof id === 'string' && ID.test(id)))].slice(0, 12);

export function readActiveTemplates(projectPath, fs = { readFileSync, statSync }) {
  try {
    const file = join(projectPath, TEMPLATES_FILE);
    if (fs.statSync(file).size > 4096) return [];
    return validIds(JSON.parse(fs.readFileSync(file, 'utf8'))?.active);
  } catch { return []; }
}

/** Record built-in templates selected at project creation, not Agent instructions. */
export function writeActiveTemplates(projectPath, ids, fs = { writeFileSync, mkdirSync, renameSync }) {
  const file = join(projectPath, TEMPLATES_FILE);
  fs.mkdirSync(dirname(file), { recursive: true });
  const active = validIds(ids);
  const temporary = `${file}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify({ version: 1, active }, null, 2)}\n`, 'utf8');
  fs.renameSync(temporary, file);
  return active;
}
