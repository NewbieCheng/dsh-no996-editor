import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { transformSync } from 'esbuild';

const src = resolve(process.env.OPENFILM_SOURCE || '.upstream/export-fix', 'apps/desktop/chat/src');
const skip = !existsSync(src) && !process.env.OPENFILM_SOURCE && 'Set OPENFILM_SOURCE to the patched OpenFilm checkout';

// Run the actual TS/TSX modules with no browser, bridge or model.
function load(file, imports = {}) {
  const { code } = transformSync(readFileSync(resolve(src, file), 'utf8'), {
    format: 'cjs', loader: file.endsWith('tsx') ? 'tsx' : 'ts', jsx: 'transform',
  });
  const mod = { exports: {} };
  new Function('module', 'require', code)(mod, key => imports[key] ?? {});
  return mod.exports;
}

test('approval card sends explicit ids, including close, and retains custom answers', { skip }, () => {
  const { zhCN } = load('i18n/locales/zh-CN.ts');
  const { AgentPermissionCard } = load('components/AgentPermissionCard.tsx', {
    react: { useState: initial => [initial], createElement: (type, props, ...children) => ({ type, props, children: children.flat() }) },
    '@/i18n': { useT: () => key => key.split('.').reduce((obj, field) => obj[field], zhCN) },
  });
  const answers = [];
  const render = options => AgentPermissionCard({ agentName: '智能体', permission: { title: '导出', options }, onAnswer: id => answers.push(id) });
  const card = render([
    { optionId: 'allow-once', kind: 'allow_once', name: 'Allow once' },
    { optionId: 'reject-once', kind: 'reject_once', name: 'Reject' },
  ]);
  const buttons = card.children[0].children;
  assert.deepEqual(buttons.map(button => button.children[0]), ['不允许', '仅允许本次']);
  buttons.forEach(button => button.props.onClick());
  card.props.onClose();
  const custom = render([{ optionId: 'custom', kind: 'allow_once', name: '仅允许读取' }]);
  assert.equal(custom.children[0].children[1].children[0], '仅允许读取');
  custom.props.onClose();
  assert.deepEqual(answers, ['reject-once', 'allow-once', 'reject-once', null]);
});

test('live and historical export requests, status and cancellation are distinct from film checks', { skip }, () => {
  const transcript = load('lib/agent-transcript.ts');
  const { hostOpenfilmActivity } = load('lib/local-agent-run.ts', { '@/lib/agent-transcript': transcript });
  const locales = ['zh-CN', 'en-US', 'ja', 'ko', 'es'].map(lang => Object.values(load(`i18n/locales/${lang}.ts`))[0]);
  for (const [action, key] of [['start', 'export'], ['status', 'exportStatus'], ['cancel', 'exportCancel']]) {
    const live = hostOpenfilmActivity('no996_export', { action });
    assert.equal(live.act, `film.${key}`);
    const [old] = transcript.toTraceLogItems([{ kind: 'act', act: 'film.check', tool: 'no996_export', detail: action }]);
    assert.equal(old.label, `act.${live.act}`);
    assert.equal(old.detail, undefined);
    for (const words of locales) {
      assert.ok(words.composer.agentPermissionAllowOnce);
      assert.ok(words.act.film[key] && words.actDone.film[key]);
    }
  }
  assert.equal(hostOpenfilmActivity('no996_export').act, 'film.export');
  assert.equal(hostOpenfilmActivity('no996_cli').act, 'film.check');
});
