const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  let res;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError(
      'Unable to reach the ClassRescue backend server. Verify the API server is running.',
      0,
      null
    );
  }

  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const detail =
      (data && typeof data === 'object' && (data.detail || data.message)) ||
      (typeof data === 'string' && data) ||
      `Request failed with status ${res.status}`;
    throw new ApiError(detail, res.status, data);
  }
  return data;
}

export const api = {
  getHealth: () => request('/api/health'),
  getStats: () => request('/api/dashboard/stats'),
  getTimetable: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v && v !== 'all') qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/timetable/current${suffix}`);
  },
  getResources: () => request('/api/resources/availability'),
  addAvailability: (payload) =>
    request('/api/resources/availability', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deleteAvailability: (id) =>
    request(`/api/resources/availability/${id}`, { method: 'DELETE' }),
  analyseDisruption: (message) =>
    request('/api/disruptions/analyse', {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),
  simulateDisruption: (payload) =>
    request('/api/disruptions/simulate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  applyDisruption: (disruption, alternative, generateAiNotice = true) =>
    request('/api/disruptions/apply', {
      method: 'POST',
      body: JSON.stringify({
        disruption,
        alternative,
        generate_ai_notice: generateAiNotice,
      }),
    }),
  recordUnresolved: (disruption) =>
    request('/api/disruptions/record-unresolved', {
      method: 'POST',
      body: JSON.stringify(disruption),
    }),
  validateAssignment: (payload) =>
    request('/api/timetable/validate-assignment', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getDisruptionHistory: () => request('/api/disruptions/history'),
  getTimetableHistory: () => request('/api/timetable/history'),
  undoLastChange: () =>
    request('/api/timetable/undo', { method: 'POST' }),
  restoreVersion: (versionNumber) =>
    request('/api/timetable/restore', {
      method: 'POST',
      body: JSON.stringify({ version_number: versionNumber }),
    }),
  resetBaseline: () =>
    request('/api/system/reset', { method: 'POST' }),
  getNotifications: () => request('/api/notifications'),
  generateNotifications: (payload = {}) =>
    request('/api/notifications/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  askQuery: (question) =>
    request('/api/query', {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),
  // Administration: Academic Resources Management
  getAdminFaculty: () => request('/api/admin/faculty'),
  createFaculty: (payload) =>
    request('/api/admin/faculty', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateFaculty: (id, payload) =>
    request(`/api/admin/faculty/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteFaculty: (id) =>
    request(`/api/admin/faculty/${id}`, { method: 'DELETE' }),
  getAdminRooms: (roomType) =>
    request(`/api/admin/rooms${roomType ? `?room_type=${encodeURIComponent(roomType)}` : ''}`),
  createRoom: (payload) =>
    request('/api/admin/rooms', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateRoom: (id, payload) =>
    request(`/api/admin/rooms/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteRoom: (id) =>
    request(`/api/admin/rooms/${id}`, { method: 'DELETE' }),
  getAvailabilityMatrix: () => request('/api/admin/availability/matrix'),
  setAvailabilitySlot: (payload) =>
    request('/api/admin/availability/slot', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
};

export { ApiError };
