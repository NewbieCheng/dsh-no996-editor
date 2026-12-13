const BASE = '/api/no996-native';

async function request(path, { method = 'GET', body, signal } = {}) {
  const opts = {
    method,
    credentials: 'same-origin',
    headers: { accept: 'application/json' },
    signal,
  };
  if (body !== undefined) {
    opts.headers['content-type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(`${BASE}${path}`, opts);
  const data = await res.json().catch(() => null);
  if (!res.ok || data?.ok === false) {
    const err = new Error(data?.error?.message || `HTTP ${res.status}`);
    err.code = data?.error?.code || 'HTTP_ERROR';
    err.traceId = data?.error?.traceId;
    err.details = data?.error?.details;
    throw err;
  }
  return data;
}

export function createNativeApiClient() {
  return {
    bootstrap: (filter = 'all', q = '') =>
      request(`/bootstrap?filter=${encodeURIComponent(filter)}&q=${encodeURIComponent(q)}`),
    listProjects: (filter = 'all', q = '') =>
      request(`/projects?filter=${encodeURIComponent(filter)}&q=${encodeURIComponent(q)}`),
    createProject: (name, workTitle) =>
      request('/projects', { method: 'POST', body: { name, workTitle } }),
    createWork: (projectId, title, kind = 'timeline') =>
      request(`/projects/${encodeURIComponent(projectId)}/works`, { method: 'POST', body: { title, kind } }),
    createBranch: (projectId, workId, name, fromRevision) =>
      request(`/projects/${encodeURIComponent(projectId)}/works/${encodeURIComponent(workId)}/branches`, {
        method: 'POST',
        body: { name, fromRevision },
      }),
    setProjectView: (projectId, flags) =>
      request(`/projects/${encodeURIComponent(projectId)}/view`, { method: 'PATCH', body: flags }),
    getSnapshot: (projectId, workId, branchId = 'main', signal) =>
      request(`/works/${encodeURIComponent(projectId)}/${encodeURIComponent(workId)}/${encodeURIComponent(branchId)}/snapshot`, { signal }),
    setWorkMode: (projectId, workId, branchId, mode) =>
      request(`/works/${encodeURIComponent(projectId)}/${encodeURIComponent(workId)}/${encodeURIComponent(branchId)}/mode`, {
        method: 'POST',
        body: { mode },
      }),
    applyEdit: (projectId, workId, branchId, { baseRevision, opId, ops, summary }) =>
      request(`/works/${encodeURIComponent(projectId)}/${encodeURIComponent(workId)}/${encodeURIComponent(branchId)}/edit`, {
        method: 'POST',
        body: { baseRevision, opId, ops, summary },
      }),
    proposeCandidate: (projectId, workId, branchId, { baseRevision, ops, summary, createdBy = 'agent' }) =>
      request(`/works/${encodeURIComponent(projectId)}/${encodeURIComponent(workId)}/${encodeURIComponent(branchId)}/candidates`, {
        method: 'POST',
        body: { baseRevision, ops, summary, createdBy },
      }),
    diffCandidate: (projectId, workId, branchId, candidateId) =>
      request(`/works/${encodeURIComponent(projectId)}/${encodeURIComponent(workId)}/${encodeURIComponent(branchId)}/candidates/${encodeURIComponent(candidateId)}/diff`),
    acceptCandidate: (projectId, workId, branchId, candidateId) =>
      request(`/works/${encodeURIComponent(projectId)}/${encodeURIComponent(workId)}/${encodeURIComponent(branchId)}/candidates/${encodeURIComponent(candidateId)}/accept`, { method: 'POST', body: {} }),
    rejectCandidate: (projectId, workId, branchId, candidateId) =>
      request(`/works/${encodeURIComponent(projectId)}/${encodeURIComponent(workId)}/${encodeURIComponent(branchId)}/candidates/${encodeURIComponent(candidateId)}/reject`, { method: 'POST', body: {} }),
    restoreRevision: (projectId, workId, branchId, revision) =>
      request(`/works/${encodeURIComponent(projectId)}/${encodeURIComponent(workId)}/${encodeURIComponent(branchId)}/restore`, {
        method: 'POST',
        body: { revision },
      }),
    listLibrary: (q = '', category = '') =>
      request(`/library?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}`),
    previewFrame: (projectId, workId, branchId, ticks, signal) =>
      request('/media/preview', { method: 'POST', body: { projectId, workId, branchId, ticks }, signal }),
    queueExport: (projectId, workId, branchId, outputName) =>
      request('/media/export', { method: 'POST', body: { projectId, workId, branchId, outputName } }),
    getExportStatus: (jobId) =>
      request(`/media/jobs/${encodeURIComponent(jobId)}`),
    cancelExport: (jobId) =>
      request(`/media/jobs/${encodeURIComponent(jobId)}/cancel`, { method: 'POST', body: {} }),
    listSessions: (projectId, workId) =>
      request(`/sessions/${encodeURIComponent(projectId)}${workId ? `?workId=${encodeURIComponent(workId)}` : ''}`),
    bindNewSession: (projectId, workId, branchId, draftToken, title) =>
      request(`/sessions/${encodeURIComponent(projectId)}/bind`, {
        method: 'POST',
        body: { workId, branchId, draftToken, title },
      }),
    getTeamBoard: (leadSessionId) =>
      request(`/team/${encodeURIComponent(leadSessionId)}/board`),
    configureTeam: (leadSessionId, enabled) =>
      request(`/team/${encodeURIComponent(leadSessionId)}/configure`, { method: 'POST', body: { enabled } }),
    createTeamTask: (leadSessionId, title, description) =>
      request(`/team/${encodeURIComponent(leadSessionId)}/tasks`, { method: 'POST', body: { title, description } }),
    reconcileTeam: (leadSessionId) =>
      request(`/team/${encodeURIComponent(leadSessionId)}/reconcile`, { method: 'POST', body: {} }),
  };
}
