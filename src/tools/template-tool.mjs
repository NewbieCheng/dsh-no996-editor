// What the agent may know about the person's templates: which exist, what each
// one asks for. Never the scene HTML, never the asset bytes, never a path on
// disk — the agent fills slots through the existing template channels, it does
// not edit a template by hand.
export function createTemplateTool({ isProjectAgent, store } = {}) {
  // A template library grows past a screenful quickly, so the agent can search
  // it by the words a person would use rather than matching ids by hand.
  const list = async (query = '') => {
    const needle = String(query ?? '').trim().toLowerCase().slice(0, 60);
    const items = await store.list();
    return items
      .filter(item => !needle || `${item.title} ${item.description ?? ''}`.toLowerCase().includes(needle))
      .slice(0, 50)
      .map(item => ({ id: item.id, title: item.title, canvas: item.canvas, scenes: item.scenes, slots: item.slots ?? 0, hasBgm: item.hasBgm, source: item.source ?? 'local' }));
  };
  const detail = async (id, { scene, offset = 0, limit = 32 } = {}) => {
    const recipe = await store.get(id);
    if (scene && !recipe.scenes.some(item => item.id === scene)) throw Object.assign(new Error('Unknown scene'), { code: 'TEMPLATE_INPUT' });
    const selected = (recipe.slots ?? []).filter(slot => !scene || slot.sceneId === scene);
    const page = selected.slice(offset, offset + limit);
    return {
      id: recipe.id,
      title: recipe.title,
      description: recipe.description,
      canvas: recipe.canvas,
      scenes: recipe.scenes.map(scene => ({ id: scene.id, title: scene.title, duration: scene.duration })),
      assets: recipe.assets.map(asset => ({ kind: asset.kind, bytes: asset.bytes })),
      slots: page.map(slot => ({ id: slot.id, kind: slot.kind, label: slot.label, required: slot.required === true, ...(slot.sceneId ? { sceneId: slot.sceneId } : {}) })),
      slotPage: { total: selected.length, offset, limit, next: offset + page.length < selected.length ? offset + page.length : null },
      hasBgm: Boolean(recipe.bgm),
    };
  };
  return {
    name: 'no996_template',
    description: '查看本机模板库：有哪些模板、每个模板需要哪些可替换槽位（文字/图片/视频/音频）、必填与否。只读，拿不到页面源码或素材内容；要用模板开工时，把槽位值交给模板创建流程（template:local-create），不要手改模板。',
    parameters: {
      type: 'object', additionalProperties: false, required: ['op'],
      properties: {
        op: { type: 'string', enum: ['list', 'get'], description: 'list 列出模板（可用 q 按名称或说明搜索）；get 看一个模板的槽位。' },
        q: { type: 'string', description: 'op=list：按标题或说明筛选，最多 50 条。' },
        id: { type: 'string', description: 'op=get：模板 id。' },
        scene: { type: 'string', description: '可选：只看这个场景的槽位。' },
        offset: { type: 'integer', minimum: 0, maximum: 2048, description: '槽位页起点，默认 0；可用上页的 slotPage.next。' },
        limit: { type: 'integer', minimum: 1, maximum: 64, description: '每页槽位数，默认 32。' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } },
      render: (_args, value) => [{ type: 'text', text: value?.text ?? '' }],
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      if (typeof isProjectAgent !== 'function' || isProjectAgent(exec?.agent) !== true) return { text: JSON.stringify({ error: 'TEMPLATE_TOOL_PROJECT_ONLY' }) };
      if (!store || typeof store.list !== 'function') return { text: JSON.stringify({ error: 'TEMPLATE_STORE_UNAVAILABLE' }) };
      if (args?.op === 'list') return { text: JSON.stringify({ templates: await list(args.q) }) };
      if (args?.op === 'get') {
        if (typeof args.id !== 'string' || !/^[a-z0-9][a-z0-9.-]{1,80}$/i.test(args.id)) return { text: JSON.stringify({ error: 'TEMPLATE_INPUT' }) };
        const { scene, offset = 0, limit = 32 } = args;
        if ((scene !== undefined && (typeof scene !== 'string' || !scene || scene.length > 128)) ||
          !Number.isSafeInteger(offset) || offset < 0 || offset > 2048 || !Number.isSafeInteger(limit) || limit < 1 || limit > 64) {
          return { text: JSON.stringify({ error: 'TEMPLATE_INPUT' }) };
        }
        try { return { text: JSON.stringify({ template: await detail(args.id, { scene, offset, limit }) }) }; }
        catch (error) { return { text: JSON.stringify({ error: error?.code === 'ENOENT' ? 'TEMPLATE_NOT_FOUND' : error?.code === 'TEMPLATE_INPUT' ? 'TEMPLATE_INPUT' : 'TEMPLATE_UNAVAILABLE' }) }; }
      }
      return { text: JSON.stringify({ error: 'TEMPLATE_INPUT' }) };
    },
  };
}
