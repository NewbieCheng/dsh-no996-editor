// Agent-only capabilities; this policy does not govern human editing controls.
export const GROUPS = Object.freeze({
  network: '联网检索与网页素材',
  generation: '生成素材',
  speech: '配音与转写',
  vision: '抠像与构图分析',
  export: 'Agent 导出',
});

const wholeTools = Object.freeze({
  web_search: 'network', web_fetch: 'network', no996_web_search: 'network',
  no996_transcribe: 'speech', no996_cutout: 'vision', no996_face_analysis: 'vision', no996_export: 'export',
});
const mediaGroup = verb => {
  if (['tts', 'voice', 'asr', 'translate'].includes(verb)) return 'speech';
  if (['web-search', 'image-search'].includes(verb)) return 'network';
  if (verb === 'cutout') return 'vision';
  return 'generation';
};

export function capabilityChoices(value) {
  return Object.fromEntries(Object.keys(GROUPS).map(id => [id, value?.[id] !== false]));
}

export function createCapabilityPolicy({ preferences, readiness = {} }) {
  const choices = async () => capabilityChoices((await preferences.get()).creationCapabilities);
  const toolGroup = (name, args) => {
    if (name === 'no996_assets' && (args?.inspectUrl || args?.fromUrl)) return 'network';
    if (name === 'no996_get' && args?.list !== true) return mediaGroup(String(args?.verb ?? '').trim().toLowerCase());
    if (name === 'no996_library' && args?.take && /^(music|sound|sfx)$/i.test(args?.kind ?? '')) return 'network';
    return Object.hasOwn(wholeTools, name) ? wholeTools[name] : undefined;
  };
  const enabled = async group => (await choices())[group] === true;
  const allowed = async (name, args) => {
    const group = toolGroup(name, args);
    return !group || await enabled(group);
  };
  return {
    enabled,
    allowed,
    async visible(name) {
      if (name === 'no996_get') {
        const current = await choices();
        return current.network || current.generation || current.speech || current.vision;
      }
      return !Object.hasOwn(wholeTools, name) || await enabled(wholeTools[name]);
    },
    wrap(tool, isProjectAgent) {
      return { ...tool, execute: async (args, exec) => {
        if (!isProjectAgent(exec?.agent)) throw new Error('仅剪辑项目会话可使用此工具。');
        if (!await allowed(tool.name, args)) throw Object.assign(new Error('此能力已在视频创作台设置中关闭。'), { code: 'CREATION_CAPABILITY_DISABLED' });
        return tool.execute(args, exec);
      } };
    },
    async list() {
      const current = await choices();
      return Promise.all(Object.entries(GROUPS).map(async ([id, label]) => {
        const status = !current[id] ? 'disabled' : typeof readiness[id] === 'function'
          ? await Promise.resolve().then(readiness[id]).catch(() => 'unknown') : 'enabled';
        return { id, label, enabled: current[id], status };
      }));
    },
  };
}
