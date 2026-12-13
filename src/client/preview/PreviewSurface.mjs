import { formatTimecode, TICKS_PER_SECOND } from '../../domain/edit/edit-engine.mjs';

export function createPreviewSurface(React) {
  const h = React.createElement;

  return function PreviewSurface({
    snapshot,
    frame,
    playheadTicks,
    playing,
    mediaCaps,
    onTogglePlay,
    onSeek,
  }) {
    const doc = snapshot?.document;
    const fps = doc?.stage?.fps ?? [30, 1];
    const tc = formatTimecode(playheadTicks, fps);
    const frameSrc = frame?.imageDataUrl || frame?.svgDataUrl;

    return h('div', { className: 'no996-ns-preview-stage', 'data-no996-source': 'preview.stage' },
      mediaCaps && !mediaCaps.ffmpegAvailable
        ? h('div', { className: 'no996-ns-banner', style: { position: 'absolute', top: 0, left: 0, right: 0 } },
          '当前环境未检测到 FFmpeg 编码器，项目浏览与时间轴编辑不受影响，导出功能将不可用。')
        : null,
      !doc
        ? h('div', { style: { opacity: 0.7 } }, '请在左侧选择一个作品以预览画面')
        : h(React.Fragment, null,
          frameSrc
            ? h('img', {
              className: 'no996-ns-preview-img',
              src: frameSrc,
              alt: doc.title,
            })
            : h('div', { style: { opacity: 0.7 } }, '正在加载预览帧…'),
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, marginTop: 10, flexWrap: 'wrap', justifyContent: 'center' } },
            h('button', { type: 'button', className: 'no996-ns-btn primary', onClick: onTogglePlay }, playing ? '暂停' : '播放'),
            h('span', { style: { fontFamily: 'monospace', fontSize: 12 } }, tc),
            h('input', {
              type: 'range',
              min: 0,
              max: TICKS_PER_SECOND * 15,
              step: Math.round(TICKS_PER_SECOND / 30),
              value: playheadTicks,
              onChange: (e) => onSeek(Number(e.target.value)),
              style: { width: 160 },
            }),
            h('span', { className: 'no996-ns-badge', style: { color: '#e4e4e7', background: 'rgba(255,255,255,0.12)' } }, `${doc.stage?.width ?? 1080}×${doc.stage?.height ?? 1920}`),
          ),
        ),
    );
  };
}
