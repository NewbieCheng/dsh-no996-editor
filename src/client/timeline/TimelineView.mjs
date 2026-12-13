import { formatTimecode, TICKS_PER_SECOND } from '../../domain/edit/edit-engine.mjs';

export function createTimelineView(React) {
  const h = React.createElement;
  const { useState } = React;

  return function TimelineView({
    snapshot,
    playheadTicks,
    libraryItems = [],
    onApplyOps,
    onUndo,
    onRedo,
    canUndo,
    canRedo,
    onSeek,
  }) {
    const [selectedClip, setSelectedClip] = useState(null);
    const [subtitleText, setSubtitleText] = useState('');
    const [showLibrary, setShowLibrary] = useState(false);

    const doc = snapshot?.document;
    if (!doc) {
      return h('div', { className: 'no996-ns-timeline', style: { alignItems: 'center', justifyContent: 'center' } }, '未加载时间轴');
    }

    const fps = doc.stage?.fps ?? [30, 1];

    const handleAddSampleClip = () => {
      const v1 = doc.tracks?.find(t => t.id === 'v1');
      const endAt = (v1?.clips || []).reduce((m, c) => Math.max(m, c.at + c.duration), 0);
      const id = `clip-${Date.now().toString(36)}`;
      onApplyOps([{
        type: 'insertClip',
        trackId: 'v1',
        clip: {
          id,
          assetId: 'sample-footage',
          label: `镜头 ${(v1?.clips?.length ?? 0) + 1}`,
          kind: 'video',
          at: endAt,
          in: 0,
          duration: TICKS_PER_SECOND * 3,
          volume: 1,
        },
      }], `插入镜头 ${id}`);
    };

    const handleSplitSelected = () => {
      if (!selectedClip) return;
      const track = doc.tracks?.find(t => t.id === selectedClip.trackId);
      const clip = track?.clips?.find(c => c.id === selectedClip.clipId);
      if (!clip) return;
      const splitAt = (playheadTicks > clip.at && playheadTicks < clip.at + clip.duration)
        ? playheadTicks
        : Math.round(clip.at + clip.duration / 2);
      onApplyOps([{
        type: 'splitClip',
        trackId: selectedClip.trackId,
        clipId: selectedClip.clipId,
        splitAt,
      }], `分割片段 ${selectedClip.clipId}`);
    };

    const handleDeleteSelected = () => {
      if (!selectedClip) return;
      onApplyOps([{
        type: 'deleteClip',
        trackId: selectedClip.trackId,
        clipId: selectedClip.clipId,
      }], `删除片段 ${selectedClip.clipId}`);
      setSelectedClip(null);
    };

    const handleAddSubtitle = () => {
      if (!subtitleText.trim()) return;
      onApplyOps([{
        type: 'setSubtitle',
        subtitle: {
          id: `sub-${Date.now().toString(36)}`,
          trackId: 'sub1',
          at: playheadTicks,
          duration: TICKS_PER_SECOND * 2,
          text: subtitleText.trim(),
        },
      }], `添加字幕: ${subtitleText.trim()}`);
      setSubtitleText('');
    };

    const handleApplyTransition = (item) => {
      if (!selectedClip) return;
      onApplyOps([{
        type: 'setTransition',
        trackId: selectedClip.trackId,
        clipId: selectedClip.clipId,
        edge: 'in',
        transition: {
          id: `tr-${Date.now().toString(36)}`,
          libraryId: item.id,
          kind: item.title || item.id,
          durationTicks: Math.round(TICKS_PER_SECOND * 0.5),
        },
      }], `应用转场 ${item.title}`);
      setShowLibrary(false);
    };

    return h('div', { className: 'no996-ns-timeline', 'data-no996-source': 'timeline.editor' },
      h('div', { className: 'no996-ns-topbar', style: { padding: '6px 10px' } },
        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' } },
          h('button', { type: 'button', className: 'no996-ns-btn primary', onClick: handleAddSampleClip }, '+ 插入片段'),
          h('button', { type: 'button', className: 'no996-ns-btn', disabled: !selectedClip, onClick: handleSplitSelected }, '分割'),
          h('button', { type: 'button', className: 'no996-ns-btn', disabled: !selectedClip, onClick: handleDeleteSelected }, '删除'),
          h('button', { type: 'button', className: 'no996-ns-btn', disabled: !selectedClip, onClick: () => setShowLibrary(v => !v) }, '转场/特效库'),
          h('button', { type: 'button', className: 'no996-ns-btn', disabled: !canUndo, onClick: onUndo }, '撤销'),
          h('button', { type: 'button', className: 'no996-ns-btn', disabled: !canRedo, onClick: onRedo }, '重做'),
        ),
        h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
          h('input', {
            className: 'no996-ns-input',
            style: { width: 140 },
            placeholder: '在播放头加字幕…',
            value: subtitleText,
            onChange: (e) => setSubtitleText(e.target.value),
          }),
          h('button', { type: 'button', className: 'no996-ns-btn', disabled: !subtitleText.trim(), onClick: handleAddSubtitle }, '+ 字幕'),
        ),
      ),
      showLibrary
        ? h('div', { style: { padding: '6px 10px', borderBottom: '1px solid rgba(255,255,255,0.08)', display: 'flex', gap: 6, flexWrap: 'wrap', maxHeight: 70, overflowY: 'auto' } },
          libraryItems.slice(0, 12).map(item => h('button', {
            key: item.id,
            type: 'button',
            className: 'no996-ns-btn',
            onClick: () => handleApplyTransition(item),
          }, `${item.title} (${item.category})`)),
        )
        : null,
      h('div', { className: 'no996-ns-scroll', style: { padding: 0 } },
        (doc.tracks || []).map(track => h('div', { key: track.id, className: 'no996-ns-track' },
          h('div', { style: { width: 110, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 } },
            h('span', { style: { fontWeight: 600, fontSize: 12 } }, track.name),
            h('button', {
              type: 'button',
              className: 'no996-ns-btn',
              style: { padding: '1px 5px', fontSize: 11 },
              onClick: () => onApplyOps([{ type: 'setTrackLock', trackId: track.id, locked: !track.locked }], `${track.locked ? '解锁' : '锁定'}轨道 ${track.id}`),
            }, track.locked ? '🔒' : '🔓'),
          ),
          h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', flex: 1 } },
            track.kind === 'subtitle'
              ? (doc.subtitles || []).map(sub => h('div', {
                key: sub.id,
                className: 'no996-ns-clip',
                onClick: () => onSeek(sub.at),
              }, `💬 ${sub.text} (${formatTimecode(sub.at, fps)})`))
              : (track.clips || []).map(clip => {
                const isSel = selectedClip?.trackId === track.id && selectedClip?.clipId === clip.id;
                return h('div', {
                  key: clip.id,
                  className: `no996-ns-clip${isSel ? ' selected' : ''}`,
                  onClick: () => {
                    setSelectedClip({ trackId: track.id, clipId: clip.id });
                    onSeek(clip.at);
                  },
                }, `${clip.label || clip.assetId} · ${Math.round(clip.duration / TICKS_PER_SECOND)}s${clip.transitionIn ? ` [${clip.transitionIn.kind}]` : ''}`);
              }),
          ),
        )),
      ),
    );
  };
}
