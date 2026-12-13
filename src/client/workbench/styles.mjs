const STYLE_ID = 'no996-native-studio-styles';

const CSS = `
.no996-ns-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background: var(--dsw-alias-bg-base, Canvas);
  color: var(--dsw-alias-label-primary, CanvasText);
  font-family: inherit;
  font-size: 13px;
  overflow: hidden;
}
.no996-ns-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 12%, transparent));
  background: var(--dsw-alias-bg-layer-1, color-mix(in srgb, Canvas 96%, CanvasText 4%));
  flex-shrink: 0;
}
.no996-ns-tabs {
  display: flex;
  align-items: center;
  gap: 6px;
  overflow-x: auto;
  min-width: 0;
}
.no996-ns-tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--dsw-alias-label-secondary, CanvasText);
  cursor: pointer;
  font-size: 12px;
  white-space: nowrap;
  flex-shrink: 0;
}
.no996-ns-tab:hover {
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, CanvasText 6%, transparent));
  color: var(--dsw-alias-label-primary, CanvasText);
}
.no996-ns-tab.active {
  background: var(--dsw-alias-bg-base, Canvas);
  border-color: var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 16%, transparent));
  color: var(--dsw-alias-label-primary, CanvasText);
  font-weight: 600;
}
.no996-ns-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 16%, transparent));
  background: var(--dsw-alias-bg-layer-1, color-mix(in srgb, Canvas 94%, CanvasText 6%));
  color: var(--dsw-alias-label-primary, CanvasText);
  cursor: pointer;
  font-size: 12px;
  white-space: nowrap;
  flex-shrink: 0;
}
.no996-ns-btn:hover:not(:disabled) {
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, CanvasText 10%, transparent));
}
.no996-ns-btn.primary {
  background: var(--dsw-alias-brand-primary, #2563eb);
  border-color: transparent;
  color: #fff;
}
.no996-ns-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.no996-ns-body {
  display: flex;
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.no996-ns-left {
  min-width: 240px;
  border-right: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 12%, transparent));
  background: var(--dsw-alias-bg-base, Canvas);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  flex-shrink: 0;
}
.no996-ns-center {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.no996-ns-right {
  min-width: 280px;
  border-left: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 12%, transparent));
  background: var(--dsw-alias-bg-base, Canvas);
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
  flex-shrink: 0;
}
.no996-ns-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px;
}
.no996-ns-input {
  flex: 1 1 0;
  width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 6px 8px;
  border-radius: 6px;
  border: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 18%, transparent));
  background: var(--dsw-alias-bg-base, Canvas);
  color: var(--dsw-alias-label-primary, CanvasText);
  font-size: 12px;
}
.no996-ns-card {
  border: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 12%, transparent));
  border-radius: 8px;
  padding: 8px 10px;
  margin-bottom: 8px;
  background: var(--dsw-alias-bg-layer-1, color-mix(in srgb, Canvas 96%, CanvasText 4%));
}
.no996-ns-card.active {
  border-color: var(--dsw-alias-brand-primary, #2563eb);
}
.no996-ns-badge {
  display: inline-block;
  padding: 2px 7px;
  border-radius: 999px;
  font-size: 11px;
  white-space: nowrap;
  flex-shrink: 0;
  color: var(--dsw-alias-label-secondary, CanvasText);
  background: var(--dsw-alias-interactive-bg-hover, color-mix(in srgb, CanvasText 8%, transparent));
}
.no996-ns-preview-stage {
  flex: 1;
  min-height: 180px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: #101216;
  color: #f4f4f5;
  position: relative;
  padding: 10px;
  overflow: hidden;
}
.no996-ns-preview-img {
  max-width: 100%;
  max-height: calc(100% - 42px);
  border-radius: 6px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.45);
}
.no996-ns-timeline {
  height: 240px;
  border-top: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 12%, transparent));
  display: flex;
  flex-direction: column;
  background: var(--dsw-alias-bg-layer-1, color-mix(in srgb, Canvas 97%, CanvasText 3%));
  flex-shrink: 0;
}
.no996-ns-track {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-bottom: 1px solid var(--dsw-alias-border-l1, color-mix(in srgb, CanvasText 8%, transparent));
}
.no996-ns-clip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 4px;
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #2563eb) 16%, transparent);
  border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #2563eb) 45%, transparent);
  color: var(--dsw-alias-label-primary, CanvasText);
  cursor: pointer;
  font-size: 11px;
  white-space: nowrap;
}
.no996-ns-clip.selected {
  background: color-mix(in srgb, var(--dsw-alias-brand-primary, #2563eb) 32%, transparent);
  border-color: var(--dsw-alias-brand-primary, #2563eb);
}
.no996-ns-banner {
  padding: 6px 10px;
  font-size: 12px;
  background: color-mix(in srgb, var(--dsw-alias-state-warning-primary, #d97706) 14%, transparent);
  border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-state-warning-primary, #d97706) 30%, transparent);
  color: var(--dsw-alias-state-warning-primary, #b45309);
}
@media (max-width: 1080px) {
  .no996-ns-left { width: 240px !important; min-width: 220px; }
  .no996-ns-right { width: 280px !important; min-width: 260px; }
}
@media (max-width: 820px) {
  .no996-ns-left { display: none; }
}
`;

export function installNativeStudioStyles(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc) return () => {};
  const existing = doc.getElementById(STYLE_ID);
  if (existing) {
    existing.textContent = CSS;
    return () => {
      try { existing.remove(); } catch { /* ignore */ }
    };
  }
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.appendChild(style);
  return () => {
    try { style.remove(); } catch { /* ignore */ }
  };
}
