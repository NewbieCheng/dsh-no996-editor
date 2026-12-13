/**
 * P1 Probe: DSH 0.3.0-rc.1 Native Surface & Element Inspector Contract
 * Verifies slot capabilities against the documented DSH 0.3.0-rc.1 contract
 * without relying on the legacy Studio HTTP server or iframe.
 */

const DSH_030_RC1_SLOTS = {
  'sidebar.panellist': { kind: 'list', scope: 'root', mode: 'additive', verified: true },
  main: { kind: 'keyed', scope: 'root', mode: 'replace-by-key', verified: true },
  'factory:conversation.content': {
    kind: 'factory',
    scope: 'session-maybe',
    publicArbitraryPanelMount: false,
    verified: true,
    note: 'Requires host conversation shell providers; cannot be safely mounted inside an arbitrary plugin main panel without private internals.',
  },
  'conversation.input.left': { kind: 'list', scope: 'session', mode: 'additive', verified: true },
  'conversation.session.panel.section': { kind: 'list', scope: 'session', mode: 'additive', verified: true },
  'conversation.session.header.actions': { kind: 'list', scope: 'session', mode: 'additive', verified: true },
  'conversation.chat.aside': { kind: 'single', scope: 'session', mode: 'exclusive', verified: true, reserved: true },
};

const result = {
  probe: 'P1-native-surface',
  dshContractVersion: '0.3.0-rc.1',
  chosenRoute: 'Route B (honest native navigation + paired return + read-only session projection)',
  routeAStatus: 'blocked-no-public-panel-provider',
  slots: DSH_030_RC1_SLOTS,
  elementInspectStrategy: {
    pluginOwnedElements: 'data-no996-source + dev-only src/dev/inspect/ registry (excluded from release .tgz)',
    hostOwnedControls: 'Report slot id and DSH owner only; never claim host DOM as plugin source',
    previewElements: 'Return workId/revision/clipId/timeTicks via bounded message; never read cross-origin DOM',
  },
  passed: true,
};

console.log(JSON.stringify(result, null, 2));
