// The status surfaces are their own module: the failure card must keep its
// diagnostic log inline (never a host popup), and every visible string must
// come from the locale dictionary so Chinese and English stay in sync.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStudioStatusViews } from '../src/studio/studio-status-views.mjs';
import { studioDependencyMessages } from '../src/studio/panel-failure.mjs';

const React = {
  createElement: (type, attributes, ...children) => ({ type, props: attributes || {}, children }),
};
const { renderLoading, renderFailure } = createStudioStatusViews(React);
const find = (node, type) => {
  if (!node || typeof node !== 'object') return [];
  return [...(node.type === type ? [node] : []), ...node.children.flatMap(child => Array.isArray(child) ? child.flatMap(x => find(x, type)) : find(child, type))];
};
const text = node => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  if (!node || typeof node !== 'object') return '';
  return node.children.map(text).join('');
};

test('the failure log expands inline and never opens a host dialog', () => {
  let toggled = 0, copied = 0, retried = 0;
  const props = {
    t: key => key, code: 'STUDIO_START', attempt: 0, showLog: false, copyStatus: '',
    onRetry: () => { retried += 1; },
    onToggleLog: () => { toggled += 1; },
    onCopySummary: () => { copied += 1; },
  };
  let tree = renderFailure(props);
  const toggle = find(tree, 'button').find(button => button.props['aria-controls'] === 'no996-failure-log');
  assert.ok(toggle, 'the card renders a log toggle');
  assert.equal(toggle.props['aria-expanded'], false);
  const logBefore = find(tree, 'div').find(node => node.props.id === toggle.props['aria-controls']);
  assert.equal(logBefore.props['aria-hidden'], true);
  toggle.props.onClick();
  assert.equal(toggled, 1, 'the toggle stays in the card instead of opening a dialog');

  tree = renderFailure({ ...props, showLog: true });
  const toggleAfter = find(tree, 'button').find(button => button.props['aria-controls'] === 'no996-failure-log');
  assert.equal(toggleAfter.props['aria-expanded'], true);
  const logAfter = find(tree, 'div').find(node => node.props.id === toggleAfter.props['aria-controls']);
  assert.equal(logAfter.props['aria-hidden'], false);
  assert.match(text(logAfter), /No996 Studio · Startup diagnostic/);
  const copy = find(tree, 'button').find(button => String(button.props.className).includes('n996s-text-btn'));
  copy.props.onClick();
  assert.equal(copied, 1);
  const retry = find(tree, 'button').find(button => String(button.props.className).includes('n996s-btn--accent'));
  retry.props.onClick();
  assert.equal(retried, 1);
});

test('the starting view keeps its copy on the locale dictionary', () => {
  const seen = [];
  const tree = renderLoading({ t: key => { seen.push(key); return key; } });
  assert.deepEqual(new Set(seen), new Set(['studioLoading', 'studioLoadingDesc', 'studioLoadingHint']));
  assert.match(text(tree), /studioLoading/);
});

test('the main failure card shows actionable dependency guidance instead of a blanket restart', () => {
  for (const locale of ['en', 'zh']) {
    const messages = studioDependencyMessages(locale);
    const tree = renderFailure({ t: key => messages[key] ?? key, code: 'STUDIO_KERNEL_MISMATCH', httpStatus: 503 });
    assert.match(text(find(tree, 'strong')), locale === 'zh' ? /不匹配.*重新安装/ : /do not match.*Reinstall/);
    assert.doesNotMatch(text(tree), /studioRestartDsh/);
    assert.match(text(tree), /studioRecheck/);
  }
});

test('both dictionaries carry every status string', () => {
  const entry = readFileSync(new URL('../src/studio/studio-entry.js', import.meta.url), 'utf8');
  for (const key of ['studioErrorCode', 'studioDiagnosticLog', 'studioFailureDetails', 'studioFailureDetailsHide', 'studioFailedTitle', 'studioRestartDsh']) {
    assert.equal((entry.match(new RegExp(`${key}:`, 'g')) || []).length, 2, `${key} exists in en and zh`);
  }
  const source = readFileSync(new URL('../src/studio/studio-status-views.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /[\u3400-\u9fff]/, 'views take every visible string from t()');
});
