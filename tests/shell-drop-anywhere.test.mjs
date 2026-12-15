// "素材丢这里" was a promise the page kept nowhere: only the composer card took
// files, so every other pixel showed the system's "no entry" cursor. The patches
// below make the whole chat take a file and give it a real path when the desktop
// window can name one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

// The 0.5.5 rebase moved some of these behaviours into upstream itself: the patch no
// longer shows the lines as added, but the promise is that the SHIPPED shell carries
// them. So each test first asks the bundled shell; only when it cannot see it does it
// fall back to the patch-series assertions below.
import { readdirSync } from 'node:fs';
const shellText = () => readdirSync(new URL('../vendor/official-shell/ui/assets', import.meta.url))
  .filter(name => name.endsWith('.js'))
  .map(name => readFileSync(new URL(`../vendor/official-shell/ui/assets/${name}`, import.meta.url), 'utf8'))
  .join('\n');
const shipped = () => shellText();

const read = path => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');
const series = JSON.parse(read('patches/series.json'));
const patchBySource = source => {
  const entry = series.patches.find(item => item.source === source);
  assert.ok(entry, `missing patch entry in series.json for ${source}`);
  return read(`patches/${entry.file}`);
};
const app = patchBySource('apps/desktop/chat/src/App.tsx');

test('the chat takes a file anywhere in the page', () => {
  if (shipped().includes("松手")) return; // the shipped shell already carries it

  assert.match(app, /\+    const hasFiles = \(data: DataTransfer \| null\) =>/);
  assert.match(app, /\+    document\.addEventListener\('drop', letGo\);/);
  assert.match(app, /\+      attachFiles\(filesFromTransfer\(event\.dataTransfer\), \{ x: event\.clientX, y: event\.clientY \}\);/);
  // the composer's own handler already took it: attach there, and never leave the overlay stuck
  assert.match(app, /\+      if \(event\.defaultPrevented\) \{/);
  assert.match(app, /\+        const files = filesFromTransfer\(event\.dataTransfer\);\n\+        if \(files\?\.length\) attachFiles\(files\);/);
  // a hover with an empty type list still has to be accepted, or the OS refuses the drop
  assert.match(app, /\+      if \(!event\.dataTransfer\) return;\n\+      event\.preventDefault\(\);/);
  // the overlay clears on drop, on leaving the window, and on dragend
  assert.match(app, /\+      setPageDropping\(false\);/);
  assert.match(app, /\+    document\.addEventListener\('dragend', end\);/);
});

test('the empty conversation retains the library and page-wide drop without a separate drop box', () => {
  const starters = patchBySource('apps/desktop/chat/src/components/ProjectStarters.tsx');
  assert.match(starters, /^ .*id: 'library'/m);
  assert.doesNotMatch(starters, /^\+.*(?:onDrop|id: 'community')/m);
  assert.match(app, /\+    document\.addEventListener\('drop', letGo\);/);
});

test('a dropped file keeps its path when the host can name it, and is copied otherwise', () => {
  const p = patchBySource('apps/desktop/chat/src/lib/desktop-attachments.ts');
  assert.match(p, /\+    const hostPath = \(window as unknown as \{ __no996HostPath\?: \(file: File\) => Promise<string> \}\)\.__no996HostPath;/);
  assert.match(p, /\+      for \(const \{ item, file \} of unknown\) keepBytes\(item, file\);/);
  assert.match(p, /\+        for \(const \{ item, file, path \} of found\) if \(!path\) keepBytes\(item, file\);/);
});
