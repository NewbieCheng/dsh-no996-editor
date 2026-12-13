/**
 * Runtime port contracts for No996 Native Studio.
 * Each port defines the required method names for Host/Adapter implementations.
 */

export const PORT_METHODS = Object.freeze({
  ProjectPort: ['list', 'open', 'createProject', 'createWork', 'createBranch', 'bindSession', 'setViewFlags'],
  EditPort: ['snapshot', 'applyEdit', 'propose', 'diff', 'accept', 'reject', 'restore'],
  SessionPort: ['resolve', 'listForWork', 'createOnFirstSend', 'status', 'models', 'bindToWork'],
  TeamPort: ['readSelection', 'configure', 'board', 'transition', 'dispatch', 'stopBatch', 'reconcile'],
  ArtifactPort: ['register', 'preview', 'compare', 'review'],
  MediaPort: ['probe', 'compile', 'seek', 'queueExport', 'status', 'cancel'],
  LibraryPort: ['search', 'inspect', 'preview', 'resolve', 'verify'],
  BoardPort: ['load', 'patch', 'proposeTimeline', 'validateGraph'],
});

export function assertPortContract(portName, instance) {
  const methods = PORT_METHODS[portName];
  if (!methods) throw new Error(`Unknown port: ${portName}`);
  if (!instance || typeof instance !== 'object') {
    throw new Error(`${portName} implementation must be an object`);
  }
  const missing = methods.filter(name => typeof instance[name] !== 'function');
  if (missing.length > 0) {
    throw new Error(`${portName} missing required methods: ${missing.join(', ')}`);
  }
  return instance;
}
