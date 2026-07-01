import axios from 'axios'

const api = axios.create({
  baseURL: '/api',
  timeout: 15000,
})

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('testflow_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('testflow_token')
      window.location.href = '/login'
    }
    return Promise.reject(error)
  }
)

// Auth
export const authAPI = {
  login: (data) => api.post('/auth/login', data),
  getMe: () => api.get('/auth/me'),
}

// Projects
export const projectAPI = {
  list: () => api.get('/projects'),
  get: (id) => api.get(`/projects/${id}`),
}

// Test Suites
export const suiteAPI = {
  list: (projectId) => api.get(`/projects/${projectId}/suites`),
  create: (projectId, data) => api.post(`/projects/${projectId}/suites`, data),
  update: (projectId, id, data) => api.put(`/projects/${projectId}/suites/${id}`, data),
  delete: (projectId, id) => api.delete(`/projects/${projectId}/suites/${id}`),
}

// Test Cases
export const caseAPI = {
  list: (projectId, params) => api.get(`/projects/${projectId}/cases`, { params }),
  create: (projectId, data) => api.post(`/projects/${projectId}/cases`, data),
  get: (id) => api.get(`/cases/${id}`),
  update: (id, data) => api.put(`/cases/${id}`, data),
  delete: (id) => api.delete(`/cases/${id}`),
  import: (projectId, formData) => api.post(`/projects/${projectId}/cases/import`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
}

// Iterations
export const iterationAPI = {
  list: (projectId, params) => api.get(`/projects/${projectId}/iterations`, { params }),
  create: (projectId, data) => api.post(`/projects/${projectId}/iterations`, data),
  get: (id) => api.get(`/iterations/${id}`),
  update: (id, data) => api.put(`/iterations/${id}`, data),
  addCases: (id, data) => api.post(`/iterations/${id}/cases`, data),
  removeCase: (id, caseId) => api.delete(`/iterations/${id}/cases/${caseId}`),
  updateCaseAssignee: (id, caseId, data) => api.put(`/iterations/${id}/cases/${caseId}`, data),
  batchAssign: (id, data) => api.put(`/iterations/${id}/cases/batch-assign`, data),
  batchRemove: (id, data) => api.delete(`/iterations/${id}/cases/batch`, { data }),
}

// Execution
export const executionAPI = {
  listCases: (iterationId, params) => api.get(`/iterations/${iterationId}/execution`, { params }),
  executeCase: (iterationId, caseId, data) => api.put(`/iterations/${iterationId}/execution/cases/${caseId}/execute`, data),
}

// Bugs
export const bugAPI = {
  list: (projectId, params) => api.get(`/projects/${projectId}/bugs`, { params }),
  create: (projectId, data) => api.post(`/projects/${projectId}/bugs`, data),
  get: (id) => api.get(`/bugs/${id}`),
  update: (id, data) => api.put(`/bugs/${id}`, data),
  changeStatus: (id, data) => api.put(`/bugs/${id}/status`, data),
  addComment: (id, data) => api.post(`/bugs/${id}/comments`, data),
}

// Reports
export const reportAPI = {
  list: (projectId) => api.get(`/projects/${projectId}/reports`),
  generate: (projectId, data) => api.post(`/projects/${projectId}/reports`, data),
  get: (id) => api.get(`/reports/${id}`),
  update: (id, data) => api.put(`/reports/${id}`, data),
  sendEmail: (id, data) => api.post(`/reports/${id}/send-email`, data),
  getEmailLogs: (id) => api.get(`/reports/${id}/email-logs`),
  emailPreview: (id, data) => api.post(`/reports/${id}/email-preview`, data),
}

// Users
export const userAPI = {
  list: (projectId) => api.get(`/projects/${projectId}/users`),
}

// AI Generate
export const aiAPI = {
  generate: (projectId, data) => {
    // SSE streaming - use fetch instead of axios
    const token = localStorage.getItem('testflow_token')
    return fetch(`/api/projects/${projectId}/ai/generate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    })
  },
  confirm: (projectId, generationId, data) => api.post(`/projects/${projectId}/ai/generate/${generationId}/confirm`, data),
  supplement: (projectId, data) => {
    const token = localStorage.getItem('testflow_token')
    return fetch(`/api/projects/${projectId}/ai/supplement`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    })
  },
  stats: (projectId) => api.get(`/projects/${projectId}/ai/stats`),
  quota: (projectId) => api.get(`/projects/${projectId}/ai/quota`),
}

// AI Admin Config
export const aiConfigAPI = {
  get: () => api.get('/admin/ai/config'),
  update: (data) => api.put('/admin/ai/config', data),
  testConnection: (data) => api.post('/admin/ai/test-connection', data),
}

// SMTP Config
export const smtpConfigAPI = {
  get: () => api.get('/admin/smtp/config'),
  update: (data) => api.put('/admin/smtp/config', data),
  testConnection: (data) => api.post('/admin/smtp/test-connection', data),
  getPresets: () => api.get('/admin/smtp/presets'),
}

// AI Prompt Templates
export const templateAPI = {
  list: (projectId, params) => api.get(`/projects/${projectId}/ai/templates`, { params }),
  get: (projectId, id) => api.get(`/projects/${projectId}/ai/templates/${id}`),
  create: (projectId, data) => api.post(`/projects/${projectId}/ai/templates`, data),
  update: (projectId, id, data) => api.put(`/projects/${projectId}/ai/templates/${id}`, data),
  delete: (projectId, id) => api.delete(`/projects/${projectId}/ai/templates/${id}`),
  setDefault: (projectId, id) => api.post(`/projects/${projectId}/ai/templates/${id}/set-default`),
  preview: (projectId, data) => api.post(`/projects/${projectId}/ai/templates/preview`, data),
}

// Knowledge Base Config
export const kbAPI = {
  list: (projectId) => api.get(`/projects/${projectId}/ai/kb`),
  getAvailable: (projectId) => api.get(`/projects/${projectId}/ai/kb/available`),
  associate: (projectId, data) => api.post(`/projects/${projectId}/ai/kb`, data),
  update: (projectId, kbConfigId, data) => api.put(`/projects/${projectId}/ai/kb/${kbConfigId}`, data),
  remove: (projectId, kbConfigId) => api.delete(`/projects/${projectId}/ai/kb/${kbConfigId}`),
}

export default api
