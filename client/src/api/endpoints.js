// One function per API call the screens use. Paths and field names match docs/api.md.
import { queryString, request } from './client.js';

// Auth
export const register = (body) => request('/api/auth/register', { method: 'POST', body });
export const login = (body) => request('/api/auth/login', { method: 'POST', body });
export const fetchMe = (token) => request('/api/auth/me', { token });

// Projects
export const listProjects = (token, params) =>
  request(`/api/projects${queryString(params)}`, { token });
export const createProject = (token, body) =>
  request('/api/projects', { method: 'POST', token, body });
export const getProject = (token, id) => request(`/api/projects/${id}`, { token });
export const updateProject = (token, id, body) =>
  request(`/api/projects/${id}`, { method: 'PATCH', token, body });
export const deleteProject = (token, id) =>
  request(`/api/projects/${id}`, { method: 'DELETE', token });

// Uploads. files: { packageJson?: File, packageLock?: File }, sent under those field names.
export const listUploads = (token, projectId, params) =>
  request(`/api/projects/${projectId}/uploads${queryString(params)}`, { token });
export const getUpload = (token, projectId, uploadId) =>
  request(`/api/projects/${projectId}/uploads/${uploadId}`, { token });
export function uploadFiles(token, projectId, files) {
  const formData = new FormData();
  if (files.packageJson) formData.append('packageJson', files.packageJson);
  if (files.packageLock) formData.append('packageLock', files.packageLock);
  return request(`/api/projects/${projectId}/uploads`, { method: 'POST', token, formData });
}
export const deleteUpload = (token, projectId, uploadId) =>
  request(`/api/projects/${projectId}/uploads/${uploadId}`, { method: 'DELETE', token });

// Scans
export const createScan = (token, projectId, uploadId) =>
  request(`/api/projects/${projectId}/uploads/${uploadId}/scans`, { method: 'POST', token });
export const listScans = (token, projectId, params) =>
  request(`/api/projects/${projectId}/scans${queryString(params)}`, { token });
export const getScan = (token, projectId, scanId) =>
  request(`/api/projects/${projectId}/scans/${scanId}`, { token });
export const listFindings = (token, projectId, scanId, params) =>
  request(`/api/projects/${projectId}/scans/${scanId}/findings${queryString(params)}`, { token });
export const getFixAdvice = (token, projectId, scanId) =>
  request(`/api/projects/${projectId}/scans/${scanId}/fix-advice`, { token });

// Triage
export const updateFindingTriage = (token, projectId, scanId, findingId, body) =>
  request(`/api/projects/${projectId}/scans/${scanId}/findings/${findingId}`, {
    method: 'PATCH',
    token,
    body,
  });
export const bulkTriage = (token, projectId, body) =>
  request(`/api/projects/${projectId}/findings/triage`, { method: 'POST', token, body });

// History and compare
export const getHistory = (token, projectId, params) =>
  request(`/api/projects/${projectId}/history${queryString(params)}`, { token });
export const compareScans = (token, projectId, base, head) =>
  request(`/api/projects/${projectId}/compare${queryString({ base, head })}`, { token });
