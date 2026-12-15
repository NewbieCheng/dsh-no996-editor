/**
 * `no996_batch`: the AI turns one request into several films.
 *
 * It plans first and starts only when asked to. Each work becomes a part film in
 * this conversation's own project plus one DSH child session; the Host records
 * both, the panel shows them, and nothing here guesses a path, a preset or a
 * directory. This tool is the only model-facing entry to batch producing, and it
 * exists only for a conversation bound to an OpenFilm project.
 */
import { createHash } from 'node:crypto';
import { generateOpaqueWorkId } from '../batch/film-target.mjs';
import { EFFECTIVE_PHASES } from '../native/mode-policy.mjs';

const MAX_WORKS = 10;

const fail = (message, code) => Object.assign(new Error(message), { code });

function computePlanDigest({ projectId, works, deliveryPolicy, executionMode }) {
  return createHash('sha256')
    .update(JSON.stringify({ projectId, deliveryPolicy, executionMode, works: works.map(w => ({ title: w.title, prompt: w.prompt ?? '', styleRef: w.styleRef ?? '' })) }))
    .digest('hex')
    .slice(0, 24);
}

export function createBatchTool({ isProjectAgent, projectOf, service, newBatchId, capability, confirmStart, getWorkMode, getTeamState, enableTeam } = {}) {
  const id = newBatchId ?? (() => `batch-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`);
  return {
    name: 'no996_batch',
    description: [
      '批量制片：把一次请求拆成多条影片，每条一个独立草稿与一个可续聊的子对话，全部留在当前工程里（不新建项目）。',
      'action=plan 只返回分配方案，不创建任何东西；action=start 才真正建作品并派发。',
      '用户说「各做一条」「分别按 A/B/C 风格」「批量做三条」时使用。',
      '素材数不等于片数：先按用户意图推导片数与分配；无法确定时先 plan 并问一句。',
'在「批量制片」模式下顺序固定：先问几条、差在哪，给出分配，再为每条写一份剧本，确认后才 action=start。',
      '不要用它改名、移动或删除已有影片。',
    ].join(''),
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        action: { type: 'string', enum: ['plan', 'start'], description: 'plan 只给方案；start 立即开始制作。' },
        note: { type: 'string', description: '给用户看的一行方案摘要，例如「三段口播各做一条，沿用当前竖屏模板」。' },
        deliveryPolicy: { type: 'string', enum: ['autoDeliver', 'reviewFirst'], description: 'autoDeliver：检查通过直接交付；reviewFirst：先给草稿等确认。默认 autoDeliver。' },
        executionChoice: { type: 'string', enum: ['team', 'enable_team', 'independent'], description: '当原生团队未开启时：enable_team 开启团队并执行；independent 仅本次独立派发。' },
        works: {
          type: 'array',
          maxItems: MAX_WORKS,
          description: '每条影片一项，顺序即卡片顺序。',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['title'],
            properties: {
              title: { type: 'string', description: '这条影片的短名，会显示在任务卡上。' },
              prompt: { type: 'string', description: '这条影片自己的制作要求（风格、节奏、口播对应关系）。' },
              styleRef: { type: 'string', description: '可选的风格标记，供后续复用，不影响权限。' },
            },
          },
        },
      },
      required: ['action', 'works'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['text'],
        properties: { text: { type: 'string' } },
      },
      render: (_args, value) => [{ type: 'text', text: value?.text ?? '' }],
    },
    isConcurrencySafe: () => false,
    async execute(args, exec) {
      if (typeof isProjectAgent !== 'function' || isProjectAgent(exec?.agent) !== true) {
        throw fail('This tool is available only to a conversation bound to an OpenFilm project.', 'BATCH_TOOL_SCOPE');
      }
      const project = projectOf?.(exec.agent);
      if (!project?.projectId) throw fail('This conversation is not bound to an OpenFilm project.', 'BATCH_TOOL_SCOPE');
      if (typeof service !== 'function') throw fail('批量制片服务还没有就绪。', 'BATCH_TOOL_UNAVAILABLE');
      const works = normalizeWorks(args?.works);
      const action = args?.action === 'start' ? 'start' : 'plan';
      const policy = args?.deliveryPolicy === 'reviewFirst' ? 'reviewFirst' : 'autoDeliver';

      const live = await service();
      const ready = typeof capability === 'function' ? await capability() : live.describe();
      if (!ready?.ok) throw fail(ready?.reason || '这台 DSH 没有可用的本地子智能体，批量制片不可用。', ready?.code || 'BATCH_UNAVAILABLE');

      const plan = [
        args?.note ? `${String(args.note).slice(0, 160)}` : '按下面分配各做一条。',
        '',
        ...works.map((work, index) => `${index + 1}. ${work.title}${work.prompt ? ` — ${work.prompt}` : ''}`),
        '',
        policy === 'reviewFirst' ? '交付方式：先给你看草稿，确认后再导出。' : '交付方式：检查通过后直接导出交付。',
        '每条的草稿与子对话都留在当前工程里，不新建项目。',
      ].join('\n');

      if (action === 'plan') return { text: `方案（尚未创建任何东西）：\n${plan}` };

      if (typeof getWorkMode === 'function') {
        const mode = await Promise.resolve(getWorkMode(project.projectId, project.conversation)).catch(() => null);
        const phase = mode?.effective ?? mode?.phase;
        if (!EFFECTIVE_PHASES.includes(phase) || phase !== 'produce') {
          throw fail('当前工作模式不是「动手剪辑 / 制作」（chat/design 模式仅允许讨论或出方案），已禁止创建作品与派发子智能体。', 'BATCH_MODE_BLOCKED');
        }
      }

      let executionMode = 'independent';
      let needsTeamEnable = false;
      const requestedChoice = args?.executionChoice;
      if (requestedChoice === 'team' || requestedChoice === 'enable_team') {
        if (typeof getTeamState !== 'function') {
          throw fail('原生智能体团队服务当前不可用，未启动制作；请重试、选择仅本次独立派发或取消。', 'TEAM_ENABLE_FAILED');
        }
        const teamState = await Promise.resolve(getTeamState({ project, agent: exec.agent })).catch(() => null);
        if (!teamState?.available) {
          throw fail(teamState?.reason || '原生智能体团队当前不可用，未启动制作；请重试、选择仅本次独立派发或取消。', 'TEAM_ENABLE_FAILED');
        }
        if (!teamState.enabled) {
          if (requestedChoice === 'team') {
            throw fail('原生智能体团队尚未开启，请先开启团队或明确选择仅本次独立派发。', 'TEAM_NOT_ENABLED');
          }
          if (typeof enableTeam !== 'function') {
            throw fail('当前入口不支持直接开启原生智能体团队，未启动制作；请先在团队开关开启或选择仅本次独立派发。', 'TEAM_ENABLE_FAILED');
          }
          needsTeamEnable = true;
        }
        executionMode = 'team';
      } else if (requestedChoice !== 'independent' && typeof getTeamState === 'function') {
        const teamState = await Promise.resolve(getTeamState({ project, agent: exec.agent })).catch(() => null);
        if (teamState?.available && teamState?.enabled) {
          executionMode = 'team';
        }
      }

      const preDigest = computePlanDigest({ projectId: project.projectId, works, deliveryPolicy: policy, executionMode });
      if (typeof confirmStart !== 'function') {
        throw fail('缺少批量制作确认入口，已拒绝直接派发子智能体。', 'BATCH_CONFIRM_REQUIRED');
      }
      if (await confirmStart({
        project,
        works,
        exec,
        executionMode,
        deliveryPolicy: policy,
        planDigest: preDigest,
        note: typeof args?.note === 'string' ? args.note.slice(0, 160) : '',
      }) !== true) {
        return { text: '未获得本批制作确认，未创建草稿，也没有派发子智能体或修改团队状态。' };
      }

      // M2-R03: Only enable team AFTER explicit user approval confirmation.
      if (needsTeamEnable) {
        const enabled = await Promise.resolve(enableTeam({ project, agent: exec.agent })).catch(() => null);
        if (!enabled?.enabled) {
          throw fail('原生智能体团队开启失败，未启动制作；请重试、选择仅本次独立派发或取消。', 'TEAM_ENABLE_FAILED');
        }
      }

      const batchId = id();
      const rootSessionId = project.sessionId ?? exec?.agent?.session?.id ?? exec?.agent?.id;
      const useTeamMeta = typeof getTeamState === 'function' || args?.executionChoice !== undefined;
      const planDigest = useTeamMeta ? computePlanDigest({ projectId: project.projectId, works, deliveryPolicy: policy, executionMode }) : undefined;
      const operationId = useTeamMeta
        ? (typeof exec?.callId === 'string' && exec.callId ? `${project.projectId}:${exec.callId}` : `${project.projectId}:${planDigest}:${batchId}`)
        : undefined;
      const started = await live.startBatch({
        batchId,
        projectId: project.projectId,
        sourceSessionId: rootSessionId,
        sourceConversation: project.conversation,
        ...(useTeamMeta ? { rootSessionId, operationId, planDigest, executionMode } : {}),
        works,
        deliveryPolicy: policy,
        parent: exec.agent,
      });
      const rows = (started?.view?.works ?? []).map(work => `· ${work.title}：${stateLabel(work.state)}${work.lastError?.message ? `（${work.lastError.message}）` : ''}`);
      return {
        text: [
          `已开始这一批（批次 ${batchId}）。`,
          plan,
          '',
          ...rows,
          '',
          '进度可以在剪辑台的「制片」入口看到；点某一条会打开它自己的草稿与子对话。',
        ].join('\n'),
      };
    },
  };
}

const STATE_LABELS = {
  queued: '排队中', making: '制作中', checking: '检查中', reviewable: '待你确认',
  renderQueued: '开始导出', rendering: '导出中', delivered: '已交付', needsAttention: '需要处理',
};

const stateLabel = state => STATE_LABELS[state] ?? state ?? '未知';

function normalizeWorks(raw) {
  if (!Array.isArray(raw) || raw.length === 0) throw fail('至少需要一条影片。', 'BATCH_TOOL_INPUT');
  if (raw.length > MAX_WORKS) throw fail(`一次最多 ${MAX_WORKS} 条影片。`, 'BATCH_TOOL_INPUT');
  const usedIds = new Set();
  return raw.map((work, index) => {
    if (!work || typeof work !== 'object') throw fail(`第 ${index + 1} 条影片缺少内容。`, 'BATCH_TOOL_INPUT');
    const title = typeof work.title === 'string' ? work.title.trim().slice(0, 60) : '';
    if (!title) throw fail(`第 ${index + 1} 条影片需要一个名字。`, 'BATCH_TOOL_INPUT');
    return {
      title,
      ...(typeof work.prompt === 'string' && work.prompt.trim() ? { prompt: work.prompt.trim().slice(0, 2000) } : {}),
      ...(typeof work.styleRef === 'string' && /^[A-Za-z0-9_./-]{1,120}$/.test(work.styleRef) ? { styleRef: work.styleRef } : {}),
      workId: generateOpaqueWorkId(usedIds),
    };
  });
}
