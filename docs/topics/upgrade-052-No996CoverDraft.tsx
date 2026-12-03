import React from 'react';
import { appHost } from 'openfilm/studio';

/** DSH keeps cover design in the selected editing conversation, never a separate agent. */
export function No996CoverDraft({ projectId }: { projectId: string }) {
  const [words, setWords] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<'idle' | 'done' | 'failed'>('idle');
  const abort = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => abort.current?.abort(), []);
  const zh = document.documentElement.lang.toLowerCase().startsWith('zh');
  const submit = async () => {
    if (!words.trim() || busy || !appHost?.askCover) return;
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setStatus('idle');
    const text = zh
      ? '请根据以下要求设计当前影片的整张封面（构图、文字层级和风格），先给我可编辑方案，等待我确认：\n' + words.trim()
      : 'Design the whole cover of the current film (composition, typography and style). Give me an editable proposal first and wait for confirmation:\n' + words.trim();
    try {
      const ok = await appHost.askCover({ projectId, text, signal: controller.signal });
      if (!controller.signal.aborted) setStatus(ok ? 'done' : 'failed');
    } catch { if (!controller.signal.aborted) setStatus('failed'); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  };
  return <form data-no996-cover-draft="" className="flex flex-col gap-3 p-4 text-sm" onSubmit={event => { event.preventDefault(); void submit(); }}>
    <p className="text-[var(--text-muted)]">{zh ? '送到当前剪辑对话草稿，编辑后由你发送；不会自动生成或应用封面。' : 'Place a draft in the current editing conversation; you send it. No cover is generated or applied automatically.'}</p>
    <textarea aria-label={zh ? '封面设计要求' : 'Cover design request'} value={words} onChange={event => { setWords(event.target.value); setStatus('idle'); }} rows={4} maxLength={3600}
      className="resize-none rounded-lg bg-[var(--bg-field)] px-3 py-2 text-[var(--text)] outline-none" />
    <p className="text-xs text-[var(--text-muted)]">{zh ? '当前版本不会携带画面或附件。' : 'This version does not attach the current picture or files.'}</p>
    {status === 'done' ? <p role="status">{zh ? '草稿已填，可在当前对话中编辑并发送。' : 'Draft filled. Edit and send it in the current conversation.'}</p> : null}
    {status === 'failed' ? <p role="alert">{zh ? '未能填入草稿。请确认当前项目已有可用的剪辑对话，再试一次。' : 'Could not fill the draft. Select an available editing conversation in this project and retry.'}</p> : null}
    <button type="submit" disabled={busy || !words.trim() || !appHost?.askCover} className="h-8 rounded-md bg-[var(--primary)] px-4 text-[var(--on-primary)] disabled:opacity-50">{zh ? (busy ? '正在交接…' : '送到当前对话') : (busy ? 'Preparing…' : 'Send to current conversation')}</button>
  </form>;
}
