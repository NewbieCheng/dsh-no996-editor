// Exercise the real service-menu projection and card with a synthetic catalog in Chromium.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright-core';

const ui = resolve(process.argv[2] || '.dev/diagnostics-0261-src', 'packages/openfilm/studio/ui');
const { outputFiles } = await build({ absWorkingDir: ui, stdin: { resolveDir: ui, contents: `
  import React from 'react';
  import {createRoot} from 'react-dom/client';
  import {workbenchProviders} from '@/lib/providers';
  import {menuGroupsOf, shownPickOf} from '@/lib/models';
  import {ProviderDialog} from '@/components/settings/ProvidersSection';
  const mock = (id, name, model) => ({ id, name, verbs: ['tts'], models: {tts: [{id, name: model}]}, source: null, no996VoiceStatus: 'signed-out' });
  const open = mock('openfilm','OpenFilm','Official voice fixture');
  const no996 = mock('no996','不加班','Workbench voice fixture');
  const direct = mock('elevenlabs','ElevenLabs','Direct voice fixture');
  const way = (via, pays) => ({via, model: via, pays, ready: false});
  const state = {providers:[open,no996,direct], catalog:{tts:[{key:'shared', ways:[way('openfilm','credits'),way('elevenlabs','key')]},{key:'official', ways:[way('openfilm','credits')]}]}, defaults:{tts:{via:'openfilm', model:'openfilm'}}, custom:[], signingIn:{provider:null}};
  const filtered = workbenchProviders(state);
  window.verifyServices = { untouched: state.providers.length, modelNames: menuGroupsOf(filtered,'tts').waiting.flatMap(g=>g.models.map(m=>m.name)), defaultPick: shownPickOf(filtered,'tts',null), catalog: filtered.catalog.tts.map(m=>m.ways.map(w=>w.via)) };
  createRoot(document.getElementById('root')).render(React.createElement(ProviderDialog, { provider:no996, hook:{ state:filtered }, onClose:()=>{} }));
`, loader: 'tsx' }, tsconfig: join(ui, 'tsconfig.json'), bundle: true, write: false, outdir: 'isolated-check-output', format: 'iife' });
const script = outputFiles.find(file => file.path.endsWith('.js'));
assert(script);
const executablePath = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(existsSync);
const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}) });
try {
  const page = await browser.newPage({ locale: 'zh-CN' });
  await page.route('https://fixture.invalid/**', route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<html lang="zh-CN"><body><div id="root"></div></body></html>' }));
  await page.goto('https://fixture.invalid/');
  await page.addScriptTag({content: script.text});
  const actual = await page.evaluate(() => window.verifyServices);
  assert.equal(actual.untouched, 3);
  assert.equal(actual.defaultPick, null);
  assert.deepEqual(actual.catalog, [['elevenlabs']]);
  assert.deepEqual(actual.modelNames.sort(), ['Direct voice fixture', 'Workbench voice fixture']);
  const card = page.getByRole('dialog', { name: '不加班', exact: true });
  await card.locator('[data-no996-voice-status="signed-out"]').waitFor({timeout: 5000});
  assert.equal(await card.getByText('不加班', {exact:true}).count(), 1);
  assert.equal(await card.locator('button').filter({ hasText: /Sign in|登录不加班/i }).count(), 1);
  assert.equal(await card.getByRole('button', {name:/^(连接|Connect)$/i}).count(), 0);
  console.log('PASS: real provider projection keeps direct routes, hides official models, and No996 renders one login row');
} finally { await browser.close(); }
