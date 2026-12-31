const TOKEN_KEY = 'nextgen_token';

export function getToken() { return localStorage.getItem(TOKEN_KEY); }
export function setToken(t) { if (t) localStorage.setItem(TOKEN_KEY, t); else localStorage.removeItem(TOKEN_KEY); }

async function request(path, options = {}) {
  const token = getToken();
  const res = await fetch(path, {
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  health: () => request('/api/health'),
  login: (email, password) => request('/api/auth/login', { method: 'POST', body: { email, password } }),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: payload }),
  me: () => request('/api/auth/me'),
  demoAccounts: () => request('/api/auth/demo-accounts'),
  users: (params = '') => request(`/api/users${params}`),
  pendingUsers: () => request('/api/users/pending'),
  approveUser: (id) => request(`/api/users/${id}/approve`, { method: 'POST', body: {} }),
  revokeUser: (id) => request(`/api/users/${id}/revoke`, { method: 'POST', body: {} }),
  faceEnroll: (id, templateName) => request(`/api/users/${id}/face-enroll`, { method: 'POST', body: { templateName } }),
  sessions: (params = '') => request(`/api/sessions${params}`),
  createSession: (payload) => request('/api/sessions', { method: 'POST', body: payload }),
  updateSession: (id, payload) => request(`/api/sessions/${id}`, { method: 'PATCH', body: payload }),
  startSession: (id) => request(`/api/sessions/${id}/start`, { method: 'POST', body: {} }),
  endSession: (id) => request(`/api/sessions/${id}/end`, { method: 'POST', body: {} }),
  attendance: (id) => request(`/api/sessions/${id}/attendance`),
  faceScan: (id, descriptor, faceDetected = true) => request(`/api/sessions/${id}/attendance/face-scan`, { method: 'POST', body: { descriptor, faceDetected } }),
  manualAttendance: (id, userId, status = 'present') => request(`/api/sessions/${id}/attendance/manual`, { method: 'POST', body: { userId, status } }),
  messages: (id) => request(`/api/sessions/${id}/messages`),
  sendMessage: (id, text, channel = 'chat') => request(`/api/sessions/${id}/messages`, { method: 'POST', body: { text, channel } }),
  sendSpeech: (id, text) => request(`/api/sessions/${id}/speech`, { method: 'POST', body: { text } }),
  react: (sessionId, messageId, emoji) => request(`/api/sessions/${sessionId}/messages/${messageId}/react`, { method: 'POST', body: { emoji } }),
  violations: (params = '') => request(`/api/violations${params}`),
  violationAction: (id, action, note = '') => request(`/api/violations/${id}/action`, { method: 'POST', body: { action, note } }),
  moderateParticipant: (userId, action, sessionId, note = '') => request(`/api/participants/${userId}/moderate`, { method: 'POST', body: { action, sessionId, note } }),
  engagementScore: (signals) => request('/api/engagement/score', { method: 'POST', body: { signals } }),
  sessionAnalytics: (id) => request(`/api/sessions/${id}/analytics`),
  dashboard: () => request('/api/dashboard'),
  generateReport: (sessionId) => request('/api/reports/generate', { method: 'POST', body: { sessionId } }),
  reports: () => request('/api/reports'),
  audit: () => request('/api/audit'),
};
