/**
 * Single authoritative catalog of No996 Editor film tools.
 *
 * Registration, `when` step admission, pre-execution `authorizeAction`,
 * settings/menu capability summaries, and diagnostics all read from this table.
 */

export const TOOL_GROUPS = Object.freeze({
  core: '基础与模式',
  read: '读取与检查',
  plan: '素材与方案',
  edit: '剪辑与修改',
  media: '语音与视觉',
  batch: '批量任务',
  export: '导出交付',
  stage: '实时舞台',
});

const READ_ONLY = () => ['read'];
const WRITE_ONLY = () => ['write'];
const DRAFT_ONLY = () => ['draft'];

function classifyGet(args) {
  const action = String(args?.action ?? args?.kind ?? '').trim().toLowerCase();
  if (!action || ['list', 'search', 'info', 'inspect', 'voices', 'catalog'].includes(action)) return ['read'];
  if (['download', 'fetch', 'stock', 'music', 'sfx'].includes(action)) return ['network', 'write'];
  if (['generate', 'tts', 'voice', 'image', 'video'].includes(action)) return ['network', 'write'];
  return null;
}

function classifyAssets(args) {
  const action = String(args?.action ?? '').trim().toLowerCase();
  if (!action || ['list', 'inspect', 'info', 'probe', 'read'].includes(action)) return ['read'];
  if (['import', 'add', 'remove', 'delete', 'rename', 'copy', 'download'].includes(action)) return ['write'];
  return null;
}

function classifyAudio(args) {
  const action = String(args?.action ?? '').trim().toLowerCase();
  if (!action || ['inspect', 'info', 'list', 'analyze', 'levels'].includes(action)) return ['read'];
  if (['mix', 'duck', 'volume', 'trim', 'fade', 'add', 'remove', 'replace', 'normalize', 'set'].includes(action)) return ['write'];
  return null;
}

function classifyTemplate(args) {
  const action = String(args?.action ?? '').trim().toLowerCase();
  if (!action || ['list', 'get', 'inspect', 'info', 'read'].includes(action)) return ['read'];
  if (['apply', 'create', 'save', 'update', 'delete', 'install'].includes(action)) return ['write'];
  return null;
}

function classifyLibrary(args) {
  const action = String(args?.action ?? '').trim().toLowerCase();
  if (!action || ['list', 'search', 'detail', 'info', 'templates', 'presets'].includes(action)) return ['read'];
  if (['apply', 'install', 'copy', 'add'].includes(action)) return ['write'];
  return null;
}

function classifyBatch(args) {
  const action = String(args?.action ?? '').trim().toLowerCase();
  if (action === 'plan') return ['read'];
  if (action === 'start') return ['dispatch'];
  return null;
}

function classifyExport(args) {
  const kind = String(args?.kind ?? args?.format ?? '').trim().toLowerCase();
  if (kind === 'status' || kind === 'check') return ['read'];
  return ['export'];
}

function classifyStage(args) {
  const action = String(args?.action ?? 'edit').trim().toLowerCase();
  if (action === 'read' || action === 'inspect') return ['read'];
  return ['write'];
}

function classifyFilm(args) {
  const action = String(args?.action ?? 'read').trim().toLowerCase();
  if (['read', 'inspect', 'info', 'status', 'list', 'get'].includes(action)) return ['read'];
  return ['write'];
}

function classifyStoryboard(args) {
  const action = String(args?.action ?? 'plan').trim().toLowerCase();
  if (['read', 'get', 'list', 'inspect', 'plan', 'from-script', 'propose'].includes(action)) return ['read', 'draft'];
  return ['write'];
}

export const FILM_TOOL_CATALOG = Object.freeze([
  // Core & mode
  Object.freeze({
    name: 'no996_mode',
    scopes: ['native', 'bound', 'work'],
    group: 'core',
    minPhase: 'chat',
    transport: 'eager',
    effects: ['read'],
    classify: READ_ONLY,
    factoryKey: 'mode',
  }),
  Object.freeze({
    name: 'no996_guide',
    scopes: ['native', 'bound', 'work'],
    group: 'core',
    minPhase: 'chat',
    transport: 'eager',
    effects: ['read'],
    classify: READ_ONLY,
    factoryKey: 'guide',
  }),
  Object.freeze({
    name: 'no996_draft',
    scopes: ['native', 'bound', 'work'],
    group: 'core',
    minPhase: 'chat',
    transport: 'eager',
    effects: ['draft'],
    classify: DRAFT_ONLY,
    factoryKey: 'draft',
  }),

  // Read & inspect
  Object.freeze({
    name: 'no996_film',
    scopes: ['bound', 'work'],
    group: 'read',
    minPhase: 'chat',
    transport: 'eager',
    effects: ['read', 'write'],
    classify: classifyFilm,
    factoryKey: 'film',
  }),
  Object.freeze({
    name: 'no996_frame',
    scopes: ['bound', 'work'],
    group: 'read',
    minPhase: 'chat',
    transport: 'eager',
    effects: ['read'],
    classify: READ_ONLY,
    factoryKey: 'frame',
  }),
  Object.freeze({
    name: 'no996_fonts',
    scopes: ['bound', 'work'],
    group: 'plan',
    minPhase: 'design',
    transport: 'eager',
    effects: ['read'],
    classify: READ_ONLY,
    factoryKey: 'fonts',
  }),

  // Plan & assets
  Object.freeze({
    name: 'no996_assets',
    scopes: ['bound', 'work'],
    group: 'plan',
    minPhase: 'design',
    transport: 'eager',
    effects: ['read', 'write'],
    classify: classifyAssets,
    factoryKey: 'assets',
  }),
  Object.freeze({
    name: 'no996_library',
    scopes: ['bound', 'work'],
    group: 'plan',
    minPhase: 'design',
    transport: 'eager',
    effects: ['read', 'write'],
    classify: classifyLibrary,
    factoryKey: 'library',
  }),
  Object.freeze({
    name: 'no996_storyboard',
    scopes: ['bound', 'work'],
    group: 'plan',
    minPhase: 'design',
    transport: 'eager',
    effects: ['read', 'draft', 'write'],
    classify: classifyStoryboard,
    factoryKey: 'storyboard',
  }),
  Object.freeze({
    name: 'no996_template',
    scopes: ['bound', 'work'],
    group: 'plan',
    minPhase: 'design',
    transport: 'eager',
    effects: ['read', 'write'],
    classify: classifyTemplate,
    factoryKey: 'template',
  }),
  Object.freeze({
    name: 'no996_get',
    scopes: ['bound', 'work'],
    group: 'plan',
    minPhase: 'design',
    transport: 'eager',
    effects: ['read', 'network', 'write'],
    classify: classifyGet,
    factoryKey: 'get',
  }),

  // Edit & produce
  Object.freeze({
    name: 'no996_clip',
    scopes: ['bound', 'work'],
    group: 'edit',
    minPhase: 'produce',
    transport: 'eager',
    effects: ['write'],
    classify: WRITE_ONLY,
    factoryKey: 'clip',
  }),
  Object.freeze({
    name: 'no996_audio',
    scopes: ['bound', 'work'],
    group: 'edit',
    minPhase: 'produce',
    transport: 'eager',
    effects: ['read', 'write'],
    classify: classifyAudio,
    factoryKey: 'audio',
  }),
  Object.freeze({
    name: 'no996_kit',
    scopes: ['bound', 'work'],
    group: 'edit',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['read', 'write'],
    classify: WRITE_ONLY,
    factoryKey: 'kit',
  }),
  Object.freeze({
    name: 'no996_rhythm',
    scopes: ['bound', 'work'],
    group: 'edit',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['read'],
    classify: READ_ONLY,
    factoryKey: 'rhythm',
  }),
  Object.freeze({
    name: 'no996_sfx',
    scopes: ['bound', 'work'],
    group: 'edit',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['read', 'write'],
    classify: WRITE_ONLY,
    factoryKey: 'sfx',
  }),
  Object.freeze({
    name: 'no996_brand',
    scopes: ['bound', 'work'],
    group: 'edit',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['read', 'write'],
    classify: WRITE_ONLY,
    factoryKey: 'brand',
  }),
  Object.freeze({
    name: 'no996_cli',
    scopes: ['bound', 'work'],
    group: 'edit',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['read', 'write'],
    classify: WRITE_ONLY,
    factoryKey: 'cli',
  }),

  // Media / vision / transcribe
  Object.freeze({
    name: 'no996_transcribe',
    scopes: ['bound', 'work'],
    group: 'media',
    minPhase: 'produce',
    transport: 'eager',
    effects: ['read', 'write'],
    classify: WRITE_ONLY,
    factoryKey: 'transcribe',
  }),
  Object.freeze({
    name: 'no996_vision_detect',
    scopes: ['bound', 'work'],
    group: 'media',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['read'],
    classify: READ_ONLY,
    factoryKey: 'vision',
  }),
  Object.freeze({
    name: 'no996_vision_segment',
    scopes: ['bound', 'work'],
    group: 'media',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['write'],
    classify: WRITE_ONLY,
    factoryKey: 'vision',
  }),
  Object.freeze({
    name: 'no996_vision_matting',
    scopes: ['bound', 'work'],
    group: 'media',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['write'],
    classify: WRITE_ONLY,
    factoryKey: 'vision',
  }),
  Object.freeze({
    name: 'no996_vision_track',
    scopes: ['bound', 'work'],
    group: 'media',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['read'],
    classify: READ_ONLY,
    factoryKey: 'vision',
  }),
  Object.freeze({
    name: 'no996_vision_pose',
    scopes: ['bound', 'work'],
    group: 'media',
    minPhase: 'produce',
    transport: 'defer-candidate',
    effects: ['read'],
    classify: READ_ONLY,
    factoryKey: 'vision',
  }),

  // Batch & export & stage
  Object.freeze({
    name: 'no996_batch',
    scopes: ['bound'], // Child (`work`) sessions cannot recursively create batches.
    group: 'batch',
    minPhase: 'design',
    transport: 'eager',
    effects: ['read', 'dispatch'],
    classify: classifyBatch,
    factoryKey: 'batch',
  }),
  Object.freeze({
    name: 'no996_export',
    scopes: ['bound', 'work'],
    group: 'export',
    minPhase: 'produce',
    transport: 'eager',
    effects: ['export'],
    classify: classifyExport,
    factoryKey: 'export',
  }),
  Object.freeze({
    name: 'no996_runtime_preview_edit',
    scopes: ['stage'],
    group: 'stage',
    minPhase: 'chat',
    transport: 'eager',
    effects: ['read', 'write'],
    classify: classifyStage,
    factoryKey: 'stage',
  }),
]);

const CATALOG_BY_NAME = new Map(FILM_TOOL_CATALOG.map((entry) => [entry.name, entry]));

export function catalogEntryOf(name) {
  return CATALOG_BY_NAME.get(name) ?? null;
}

export function catalogNames() {
  return FILM_TOOL_CATALOG.map((entry) => entry.name);
}
