// A hint is keyed by the exact Agent object and valid only at one verified
// first-step boundary. Missing/different module instances always keep the rules.
const simpleQuestions = new WeakMap();
export function setSimpleQuestionHint(agent, isCurrent) {
  if (!agent || (typeof agent !== 'object' && typeof agent !== 'function') || typeof isCurrent !== 'function') return () => {};
  simpleQuestions.set(agent, isCurrent);
  return () => { if (simpleQuestions.get(agent) === isCurrent) simpleQuestions.delete(agent); };
}
export function hasCurrentSimpleQuestion(agent) {
  if (!agent || (typeof agent !== 'object' && typeof agent !== 'function')) return false;
  try { return simpleQuestions.get(agent)?.() === true; } catch { return false; }
}
