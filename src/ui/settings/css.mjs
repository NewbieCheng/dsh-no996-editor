// Settings stylesheet. Token-only and scoped to the settings container.
//
// The host owns the theme tokens (`--dsw-alias-*`); this file only composes
// them. Never introduce literal colors here: the node test rejects hex and
// rgb/hsl values so light and dark themes both keep working.
export const NO996_SETTINGS_CSS = `
[data-no996-settings] {
  --no996-radius-sm: 8px;
  --no996-radius-md: 12px;
  --no996-radius-lg: 16px;
  --no996-line: 1px solid var(--dsw-alias-border-l1);
  color: var(--dsw-alias-label-primary);
  font-size: 13px;
  line-height: 1.6;
}
[data-no996-settings="root"] { display: flex; flex-direction: column; gap: 12px; }
[data-no996-settings] * { box-sizing: border-box; }
[data-no996-settings] ::placeholder { color: var(--dsw-alias-label-secondary); opacity: .8; }
[data-no996-settings="icon"] { flex: none; }

/* Account bar */
[data-no996-settings="account-logo"] { display: inline-grid; place-items: center; flex: none; width: 40px; height: 40px; border-radius: var(--no996-radius-lg); background: var(--dsw-alias-settings-card-fill); border: 1px solid var(--dsw-alias-settings-card-stroke); }
[data-no996-settings="account-logo"][data-no996-account-logo="signed-out"] svg { filter: grayscale(1); }
[data-no996-settings="account-bar"] { display: flex; align-items: center; gap: 12px; padding: 14px 16px; background: var(--dsw-alias-settings-card-fill); border: 1px solid var(--dsw-alias-settings-card-stroke); border-radius: var(--no996-radius-lg); }
[data-no996-settings="avatar"] { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 38px; height: 38px; border-radius: 999px; font-size: 15px; font-weight: 700; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent); }
[data-no996-settings="account-main"] { flex: 1; min-width: 0; }
[data-no996-settings="account-name"] { font-size: 14px; font-weight: 650; display: flex; align-items: center; gap: 8px; }
[data-no996-settings="account-sub"] { font-size: 12px; color: var(--dsw-alias-label-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-no996-settings="account-actions"] { display: flex; gap: 8px; flex: none; }

/* Tabs */
[data-no996-settings="tabs"] { display: flex; gap: 2px; padding: 4px; background: var(--dsw-alias-bg-layer-2); border: var(--no996-line); border-radius: var(--no996-radius-md); overflow-x: auto; scrollbar-width: none; }
[data-no996-settings="tab"] { flex: 1 0 auto; padding: 7px 14px; border: 1px solid transparent; border-radius: var(--no996-radius-sm); background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12.5px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: background .15s ease, color .15s ease; }
[data-no996-settings="tab"]:hover { color: var(--dsw-alias-label-primary); }
[data-no996-settings="tab"][data-no996-settings-active="1"] { background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }

/* Panels */
[data-no996-settings="panel"] { display: flex; flex-direction: column; gap: 12px; }
[data-no996-settings="panel"][hidden] { display: none; }

/* Cards */
[data-no996-settings="card"] { background: var(--dsw-alias-settings-card-fill); border: 1px solid var(--dsw-alias-settings-card-stroke); border-radius: var(--no996-radius-lg); padding: 16px 18px; }
[data-no996-settings="card-head"] { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 12px; }
[data-no996-settings="card-titles"] { min-width: 0; }
[data-no996-settings="card-title"] { font-size: 14px; font-weight: 650; margin: 0; }
[data-no996-settings="card-hint"] { font-size: 12px; color: var(--dsw-alias-label-secondary); margin: 2px 0 0; }
[data-no996-settings="card-action"] { flex: none; display: flex; gap: 8px; }
[data-no996-settings="card-body"] { display: flex; flex-direction: column; gap: 10px; }

/* Rows */
[data-no996-settings="row"] { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-top: var(--no996-line); }
[data-no996-settings="row"]:first-child { border-top: none; padding-top: 0; }
[data-no996-settings="row-leading"] { flex: none; display: inline-flex; align-items: center; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="row-main"] { min-width: 0; flex: 1; }
[data-no996-settings="row-label"] { display: flex; align-items: center; gap: 8px; font-weight: 600; flex-wrap: wrap; }
[data-no996-settings="row-detail"] { font-size: 12px; color: var(--dsw-alias-label-secondary); margin-top: 2px; word-break: break-word; }
[data-no996-settings="row-action"] { flex-shrink: 0; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }

/* Badges */
[data-no996-settings="badge"] { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 999px; font-size: 11px; font-weight: 600; border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
[data-no996-settings="badge"][data-no996-settings-tone="success"] { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-success-primary) 10%, transparent); }
[data-no996-settings="badge"][data-no996-settings-tone="error"] { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); }
[data-no996-settings="badge"][data-no996-settings-tone="warn"] { color: var(--dsw-alias-state-warn-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, transparent); }
[data-no996-settings="badge"][data-no996-settings-tone="brand"] { color: var(--dsw-alias-brand-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent); }

/* Buttons */
[data-no996-settings="btn"] { display: inline-flex; align-items: center; justify-content: center; gap: 6px; padding: 5px 12px; min-height: 30px; border-radius: var(--no996-radius-sm); font-size: 12px; font-weight: 600; cursor: pointer; background: transparent; border: var(--no996-line); color: var(--dsw-alias-label-primary); transition: border-color .15s ease, background .15s ease; }
[data-no996-settings="btn"]:disabled { opacity: .5; cursor: default; }
[data-no996-settings="btn"]:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
[data-no996-settings="btn"][data-no996-settings-variant="primary"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 13%, transparent); color: var(--dsw-alias-label-primary); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); }
[data-no996-settings="btn"][data-no996-settings-variant="primary"]:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); border-color: var(--dsw-alias-brand-primary); filter: none; }
[data-no996-settings="btn"][data-no996-settings-variant="primary"]:disabled { opacity: .55; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 30%, transparent); color: var(--dsw-alias-label-primary); }
[data-no996-settings="btn"][data-no996-settings-variant="danger"] { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 55%, transparent); }
[data-no996-settings="btn"][data-no996-settings-variant="quiet"] { border-color: transparent; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="btn"][data-no996-settings-size="sm"] { min-height: 26px; padding: 3px 9px; font-size: 11.5px; }
[data-no996-settings="icon-btn"] { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border-radius: var(--no996-radius-sm); background: transparent; border: var(--no996-line); color: var(--dsw-alias-label-secondary); cursor: pointer; }
[data-no996-settings="icon-btn"]:hover:not(:disabled) { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }
[data-no996-settings="icon-btn"]:disabled { opacity: .5; cursor: default; }

/* Switch */
[data-no996-settings="switch"] { position: relative; width: 38px; height: 22px; padding: 0; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--dsw-alias-label-secondary) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-label-secondary) 20%, transparent); cursor: pointer; transition: background .15s ease, border-color .15s ease; }
[data-no996-settings="switch"][data-no996-settings-on="1"] { background: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-label-primary); }
[data-no996-settings="switch"]:disabled { opacity: .5; cursor: default; }
[data-no996-settings="switch-knob"] { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 999px; background: var(--dsw-alias-bg-base); border: 1px solid color-mix(in srgb, var(--dsw-alias-label-primary) 35%, transparent); box-shadow: 0 1px 2px color-mix(in srgb, var(--dsw-alias-label-primary) 28%, transparent); transition: transform .15s ease; }
[data-no996-settings="switch"][data-no996-settings-on="1"] [data-no996-settings="switch-knob"] { transform: translateX(16px); }

/* Segmented control */
[data-no996-settings="segmented"] { display: inline-flex; gap: 2px; padding: 3px; background: var(--dsw-alias-bg-layer-2); border: var(--no996-line); border-radius: var(--no996-radius-sm); }
[data-no996-settings="segment"] { padding: 5px 12px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; cursor: pointer; }
[data-no996-settings="segment"][data-no996-settings-active="1"] { background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }

/* Disclosure */
[data-no996-settings="disclosure"] { border-top: var(--no996-line); }
[data-no996-settings="disclosure"]:first-child { border-top: none; }
[data-no996-settings="disclosure-head"] { display: flex; align-items: center; gap: 8px; width: 100%; padding: 9px 0; background: none; border: none; color: inherit; font-size: 13px; font-weight: 600; cursor: pointer; text-align: left; }
[data-no996-settings="disclosure-title"] { display: inline-flex; align-items: center; gap: 6px; flex: none; }
[data-no996-settings="count"] { display: inline-flex; min-width: 18px; justify-content: center; padding: 0 5px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; }
[data-no996-settings="disclosure-summary"] { flex: 1; font-size: 12px; font-weight: 400; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="disclosure-head"][data-no996-settings-open="1"] [data-no996-settings="icon"] { transform: rotate(90deg); }
[data-no996-settings="disclosure-body"] { padding: 0 0 10px; display: flex; flex-direction: column; gap: 8px; }

/* Progress */
[data-no996-settings="progress"] { height: 6px; background: var(--dsw-alias-bg-layer-2); border-radius: 999px; overflow: hidden; }
[data-no996-settings="progress-fill"] { height: 100%; background: var(--dsw-alias-brand-primary); transition: width .2s ease; }

/* Empty state */
[data-no996-settings="empty"] { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 22px 16px; text-align: center; border: 1px dashed var(--dsw-alias-border-l2); border-radius: var(--no996-radius-md); }
[data-no996-settings="empty-icon"] { display: inline-flex; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="empty-title"] { font-weight: 600; }
[data-no996-settings="empty-hint"] { margin: 0; font-size: 12px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="empty-action"] { margin-top: 4px; }

/* Inputs */
[data-no996-settings="field"] { display: flex; flex-direction: column; gap: 5px; }
[data-no996-settings="field-label"] { font-size: 12px; font-weight: 600; }
[data-no996-settings="field-hint"] { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="field-error"] { font-size: 11.5px; color: var(--dsw-alias-state-error-primary); }
[data-no996-settings="field-row"] { display: flex; gap: 8px; align-items: center; }
[data-no996-settings="input"] { flex: 1; min-width: 0; padding: 7px 10px; border-radius: var(--no996-radius-sm); border: var(--no996-line); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12.5px; font-family: inherit; }
[data-no996-settings="input"]:focus { border-color: var(--dsw-alias-brand-primary); outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); }
[data-no996-settings="input"]:disabled { opacity: .6; }
textarea[data-no996-settings="input"] { resize: vertical; min-height: 120px; line-height: 1.6; }

/* Notices */
[data-no996-settings="notice"] { display: block; margin: 0; padding: 8px 11px; border-radius: var(--no996-radius-sm); font-size: 12px; border: var(--no996-line); color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); }
[data-no996-settings="notice"][data-no996-settings-tone="error"] { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent); }
[data-no996-settings="notice"][data-no996-settings-tone="success"] { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, transparent); }

/* Skeleton */
[data-no996-settings="skeleton"] { display: flex; flex-direction: column; gap: 8px; padding: 6px 0; }
[data-no996-settings="skeleton-line"] { height: 10px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }

/* Modal */
[data-no996-settings="modal-backdrop"] { position: fixed; inset: 0; z-index: 1000; background: rgba(0,0,0,.55); display: flex; align-items: center; justify-content: center; padding: 24px; }
[data-no996-settings="modal"] { width: min(460px, 100%); max-height: 88vh; overflow: auto; background: var(--dsw-alias-bg-overlay); border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--no996-radius-lg); }
[data-no996-settings="modal-head"] { display: flex; align-items: flex-start; gap: 10px; padding: 18px 18px 14px; border-bottom: var(--no996-line); }
[data-no996-settings="modal-icon"] { display: inline-flex; align-items: center; justify-content: center; width: 34px; height: 34px; flex: none; border-radius: 999px; color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
[data-no996-settings="modal-titles"] { flex: 1; min-width: 0; }
[data-no996-settings="modal-title"] { font-size: 15px; font-weight: 650; margin: 0; }
[data-no996-settings="modal-subtitle"] { font-size: 12px; color: var(--dsw-alias-label-secondary); margin: 3px 0 0; }
[data-no996-settings="modal-body"] { padding: 16px 18px; display: flex; flex-direction: column; gap: 14px; }
[data-no996-settings="modal-actions"] { display: flex; justify-content: flex-end; gap: 8px; padding: 0 18px 18px; }

/* Captcha */
[data-no996-settings="captcha-card"] { display: flex; flex-direction: column; gap: 10px; padding: 12px; border: var(--no996-line); border-radius: var(--no996-radius-md); background: var(--dsw-alias-bg-layer-1); }
[data-no996-settings="captcha-head"] { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
[data-no996-settings="captcha-titles"] { min-width: 0; }
[data-no996-settings="captcha-title"] { font-size: 12.5px; font-weight: 650; }
[data-no996-settings="captcha-sub"] { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="captcha"] { border: var(--no996-line); border-radius: var(--no996-radius-sm); overflow: hidden; cursor: pointer; background: var(--dsw-alias-bg-base); }
[data-no996-settings="captcha-empty"] { display: flex; align-items: center; justify-content: center; min-height: 56px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: var(--no996-radius-sm); color: var(--dsw-alias-label-secondary); font-size: 12px; }

/* Select / Combobox */
[data-no996-settings="select"] { position: relative; display: inline-flex; flex-direction: column; min-width: 200px; max-width: 320px; }
[data-no996-settings="select-trigger"] { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 32px; padding: 5px 10px; border-radius: var(--no996-radius-sm); border: var(--no996-line); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12.5px; cursor: pointer; text-align: left; }
[data-no996-settings="select-trigger"]:hover:not(:disabled) { border-color: var(--dsw-alias-brand-primary); }
[data-no996-settings="select-trigger"]:disabled { opacity: .55; cursor: default; }
[data-no996-settings="select"][data-no996-settings-open="1"] [data-no996-settings="select-trigger"] { border-color: var(--dsw-alias-brand-primary); }
[data-no996-settings="select"][data-no996-settings-open="1"] [data-no996-settings="select-trigger"] [data-no996-settings="icon"] { transform: rotate(180deg); }
[data-no996-settings="select-value"] { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-no996-settings="select-value"][data-no996-settings-placeholder="1"] { color: var(--dsw-alias-label-secondary); }
[data-no996-settings="select-pop"] { position: absolute; top: calc(100% + 6px); left: 0; right: 0; z-index: 30; display: flex; flex-direction: column; background: var(--dsw-alias-bg-overlay); border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--no996-radius-md); overflow: hidden; }
[data-no996-settings="select-search"] { display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-bottom: var(--no996-line); color: var(--dsw-alias-label-secondary); }
[data-no996-settings="select-search-input"] { flex: 1; min-width: 0; border: none; outline: none; background: transparent; color: var(--dsw-alias-label-primary); font-size: 12.5px; font-family: inherit; }
[data-no996-settings="select-list"] { max-height: 240px; overflow: auto; padding: 4px; }
[data-no996-settings="select-group"] { padding: 6px 8px 2px; font-size: 10.5px; font-weight: 700; letter-spacing: .04em; color: var(--dsw-alias-label-secondary); text-transform: uppercase; }
[data-no996-settings="select-option"] { display: flex; align-items: center; gap: 8px; padding: 6px 8px; border-radius: 6px; cursor: pointer; font-size: 12.5px; }
[data-no996-settings="select-option"][data-no996-settings-active="1"] { background: var(--dsw-alias-bg-layer-2); }
[data-no996-settings="select-option"][data-no996-settings-selected="1"] { color: var(--dsw-alias-brand-primary); font-weight: 600; }
[data-no996-settings="select-option-label"] { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-no996-settings="select-option-hint"] { flex: none; font-size: 11px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="select-empty"] { padding: 16px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12px; }

/* Credits */
[data-no996-settings="credit"] { position: relative; display: inline-flex; }
[data-no996-settings="credit-chip"] { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); cursor: pointer; font-size: 12px; }
[data-no996-settings="credit-chip"]:hover { border-color: var(--dsw-alias-brand-primary); }
[data-no996-settings="credit-label"] { color: var(--dsw-alias-label-secondary); }
[data-no996-settings="credit-value"] { font-variant-numeric: tabular-nums; font-size: 13px; }
[data-no996-settings="credit-pop"] { position: absolute; right: 0; bottom: calc(100% + 8px); z-index: 40; width: 260px; padding: 12px; background: var(--dsw-alias-bg-overlay); border: 1px solid var(--dsw-alias-border-l2); border-radius: var(--no996-radius-md); }
[data-no996-settings="credit-pop-head"] { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
[data-no996-settings="credit-pop-title"] { font-weight: 650; font-size: 13px; }
[data-no996-settings="credit-pop-sub"] { font-size: 11px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="credit-lines"] { display: flex; flex-direction: column; gap: 5px; }
[data-no996-settings="credit-line"] { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12px; }
[data-no996-settings="credit-line-label"] { color: var(--dsw-alias-label-secondary); }
[data-no996-settings="credit-line-value"] { font-variant-numeric: tabular-nums; font-weight: 600; }
[data-no996-settings="credit-foot"] { margin-top: 8px; padding-top: 8px; border-top: var(--no996-line); font-size: 11px; color: var(--dsw-alias-label-secondary); }

/* Wallet summary inside Overview */
[data-no996-settings="wallet-hero"] { display: flex; align-items: baseline; gap: 10px; }
[data-no996-settings="wallet-label"] { font-size: 12px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="wallet-value"] { font-size: 30px; line-height: 1.1; font-weight: 700; font-variant-numeric: tabular-nums; }
[data-no996-settings="wallet-grid"] { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
[data-no996-settings="wallet-cell"] { padding: 9px 11px; border-radius: var(--no996-radius-sm); background: var(--dsw-alias-bg-layer-2); }
[data-no996-settings="wallet-cell-label"] { font-size: 11px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="wallet-cell-value"] { font-size: 15px; font-weight: 650; font-variant-numeric: tabular-nums; }
[data-no996-settings="wallet-meta"] { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }

/* Display-mode cards */
[data-no996-settings="mode-grid"] { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px; }
[data-no996-settings="mode-card"] { display: flex; flex-direction: column; gap: 4px; padding: 12px; text-align: left; border-radius: var(--no996-radius-md); border: var(--no996-line); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); cursor: pointer; }
[data-no996-settings="mode-card"]:hover { border-color: var(--dsw-alias-brand-primary); }
[data-no996-settings="mode-card"][data-no996-settings-active="1"] { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
[data-no996-settings="mode-title"] { font-weight: 650; font-size: 13px; display: flex; align-items: center; gap: 6px; }
[data-no996-settings="mode-desc"] { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }

/* Creation library */
[data-no996-settings="toolbar"] { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
[data-no996-settings="toolbar-spacer"] { flex: 1; }
[data-no996-settings="import"] { display: flex; align-items: center; gap: 8px; }
[data-no996-settings="entry"] { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border: var(--no996-line); border-radius: var(--no996-radius-md); background: var(--dsw-alias-bg-base); }
[data-no996-settings="entry-head"] { display: flex; align-items: center; gap: 8px; }
[data-no996-settings="entry-title"] { flex: 1; min-width: 0; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-no996-settings="entry-meta"] { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="entry-actions"] { display: flex; gap: 6px; flex-wrap: wrap; }
[data-no996-settings="editor"] { display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 35%, transparent); border-radius: var(--no996-radius-md); background: var(--dsw-alias-bg-layer-1); }
[data-no996-settings="editor-head"] { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
[data-no996-settings="editor-title"] { font-weight: 650; }
[data-no996-settings="editor-grid"] { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; align-items: start; }
[data-no996-settings="editor-actions"] { display: flex; justify-content: flex-end; gap: 8px; }
[data-no996-settings="file-row"] { display: flex; align-items: center; gap: 8px; }
[data-no996-settings="dropzone"] { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 18px 14px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: var(--no996-radius-md); background: var(--dsw-alias-bg-layer-2); text-align: center; }
[data-no996-settings="dropzone"][data-no996-settings-active="1"] { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-bg-layer-2)); }
[data-no996-settings="dropzone-icon"] { display: inline-flex; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="dropzone-title"] { font-weight: 600; }
[data-no996-settings="dropzone-hint"] { font-size: 11.5px; color: var(--dsw-alias-label-secondary); max-width: 52ch; }
[data-no996-settings="dropzone-actions"] { display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; }
[data-no996-settings="file-picker"] { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; min-height: 30px; border-radius: var(--no996-radius-sm); font-size: 12px; font-weight: 600; cursor: pointer; border: var(--no996-line); color: var(--dsw-alias-label-primary); }
[data-no996-settings="file-picker"]:hover { border-color: var(--dsw-alias-brand-primary); }
[data-no996-settings="file-chip"] { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 3px 9px; border-radius: 999px; border: var(--no996-line); background: var(--dsw-alias-bg-layer-2); font-size: 11.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-no996-settings="editor"][data-no996-settings-collapsed="1"] { gap: 0; }
[data-no996-settings="editor-collapsed-hint"] { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
[data-no996-settings="check-row"] { display: flex; align-items: center; gap: 8px; font-size: 12.5px; }
[data-no996-settings="check-row"] input { accent-color: var(--dsw-alias-brand-primary); }

/* Skill and tool lists */
[data-no996-settings="skill"] { padding: 8px 10px; background: var(--dsw-alias-bg-layer-2); border-radius: var(--no996-radius-sm); }
[data-no996-settings="skill-name"] { font-family: ui-monospace, monospace; font-size: 12px; font-weight: 600; }
[data-no996-settings="skill-desc"] { font-size: 12px; color: var(--dsw-alias-label-secondary); word-break: break-word; }

/* Credits dock */
[data-no996-settings="dock"] { position: sticky; bottom: 0; z-index: 5; display: flex; justify-content: flex-end; padding: 6px 0 2px; pointer-events: none; }
[data-no996-settings="dock"] > * { pointer-events: auto; }

/* Focus and motion */
[data-no996-settings="btn"]:focus-visible,
[data-no996-settings="icon-btn"]:focus-visible,
[data-no996-settings="tab"]:focus-visible,
[data-no996-settings="segment"]:focus-visible,
[data-no996-settings="switch"]:focus-visible,
[data-no996-settings="select-trigger"]:focus-visible,
[data-no996-settings="credit-chip"]:focus-visible,
[data-no996-settings="disclosure-head"]:focus-visible,
[data-no996-settings="captcha"]:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { [data-no996-settings] * { transition: none; } }
@media (max-width: 560px) {
  [data-no996-settings="account-bar"] { flex-wrap: wrap; }
  [data-no996-settings="account-actions"] { width: 100%; justify-content: flex-end; }
  [data-no996-settings="row"] { align-items: flex-start; flex-wrap: wrap; }
  [data-no996-settings="row-action"] { width: 100%; justify-content: flex-start; }
  [data-no996-settings="select"] { max-width: none; width: 100%; }
}
`;
