import { createDshSessionStore } from '../src/native/dsh-session-store.mjs';
import { createSessionGateway } from '../src/native/session/gateway.mjs';
import { createOfficialChatRpc } from '../src/official/official-chat-rpc.mjs';

export function nativeFixture({ archived = false, available = true, fail, changed, agent, ...options } = {}) {
  const bindings = createDshSessionStore();
  const writes = [];
  const projectId = 'project1';
  const cwd = '/film';
  bindings.setSession(projectId, 's1', { sessionId: 's1', cwd });
  const controller = {
    async list() {
      if (fail) throw new Error('private path');
      return { items: [{ sessionId: 's1', cwd, projections: { values: { title: 'First', private: 'secret' } } }] };
    },
    async state() { return { running: false, queue: [] }; },
    async events() { return { records: [], cursor: 0 }; },
  };
  const archive = {
    state: () => !available ? 'unknown' : archived ? 'archived' : 'live',
    archive: async id => { writes.push(['archive', id]); archived = true; },
    unarchive: async id => { writes.push(['restore', id]); archived = false; },
  };
  const gateway = createSessionGateway({ controller, archive, bindings, verify: async () => ({ path: cwd }), changed: changed ?? (() => {}) });
  return { dispatch: createOfficialChatRpc(gateway, agent, options), bindings, controller, gateway, writes, isArchived: () => archived };
}
