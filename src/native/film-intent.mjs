// Narrow, non-authoritative hint for the first step of an Auto film turn.
// Unknown is intentional: never infer permission, export or a batch from text.
export function isSimpleFilmQuestion(input) {
  if (typeof input !== 'string') return false;
  return /^(?:(?:请|帮我)\s*)?(?:什么是|什么叫|解释一下|介绍一下)\s*(?:视频剪辑|剪辑|分镜|字幕|转场|画幅|关键帧|时间轴|素材|导出)[?？。.!！]?$/u.test(input.trim());
}

export function inferAutoFilmPhase(input) {
  if (typeof input !== 'string') return undefined;
  const text = input.trim();
  if (isSimpleFilmQuestion(text)) return 'chat';
  if (!text || text.length > 120 || /[\r\n?？]|不要|别|无需|不需要|禁止|暂不|先不|如何|怎么|为什么|能不能|可不可以|是否|what|how|why|don't|do not/i.test(text)) return undefined;
  // These patterns are intentionally anchored and singular. Large briefs,
  // quoted text, multi-work/batch requests and vague imperatives stay unclassified.
  if (/^(?:(?:请|帮我|请帮我|麻烦|麻烦帮我)\s*)?(?:先\s*)?(?:设计|规划|写|做|出)\s*(?:(?:一份|一个|个)\s*)?(?:分镜|剪辑方案|导演方案|制片方案)[。.!！]?$/u.test(text)) return 'design';
  if (/^(?:(?:请|帮我|请帮我|麻烦|麻烦帮我)\s*)?(?:(?:现在|直接|开始)\s*)?(?:做|制作|剪|剪辑|制作一|做一)\s*(?:(?:一条|一支|一个|条|支|个)\s*)?(?:(?:口播|短|宣传|介绍)\s*)?(?:视频|影片|片子|片)[。.!！]?$/u.test(text)) return 'produce';
  // Narrow specialist requests can get their existing tool set on the first
  // step. These hints do not run a tool or replace any confirmation policy.
  const request = text.replace(/^(?:请帮我|麻烦帮我|帮我|请|麻烦)\s*/u, '').replace(/[。.!！]$/u, '');
  // Select a phase, not an approval: the live DSH session still controls delivery.
  if (/^(?:直接|现在|重新|再)?导出(?:一下)?(?:当前|这条|这个)?(?:视频|影片|成片|MP4)?(?:一下)?$/iu.test(request)) return 'produce';
  if (/^(?:(?:列出|查看)\s*(?:当前|项目)?\s*素材(?:列表)?|(?:搜索|查找|找)\s*(?:(?:一个|个)\s*)?(?:剪辑|视频)?\s*模板|(?:降低|压低)\s*(?:旁白下的)?\s*(?:背景音乐|配乐)(?:的?音量)?)$/u.test(request)) return 'design';
  if (/^(?:转写\s*(?:(?:这段|当前)\s*)?(?:口播|旁白)|(?:给|为)\s*(?:(?:这段|当前)\s*)?人像\s*抠像)$/u.test(request)) return 'produce';
  return undefined;
}
