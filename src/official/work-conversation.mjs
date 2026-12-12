// Batch work uses its existing DSH subagent address; no chat record is written.

const CONVERSATION_ID = /^work-[A-Za-z0-9_-]{1,59}$/;

export const WORK_CONVERSATION_PREFIX = 'work-';

/** `work-<workId>`, the conversation id a batch work's chat uses. */
export function workConversationId(workId) {
  const slug = String(workId ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  return slug ? `${WORK_CONVERSATION_PREFIX}${slug}`.slice(0, 64) : 'work';
}

export function isWorkConversation(conversation) {
  return typeof conversation === 'string' && CONVERSATION_ID.test(conversation);
}
