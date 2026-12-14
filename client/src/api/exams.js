import api from './client';

export const examApi = {
  banks: () => api.get('/exams/banks'),
  bank: (id) => api.get('/exams/banks/' + id),
  saveBank: (id, data) => id ? api.patch('/exams/banks/' + id, data) : api.post('/exams/banks', data),
  removeBank: (id) => api.delete('/exams/banks/' + id),
  addItems: (id, items) => api.post('/exams/banks/' + id + '/items', { items }),
  importItems: (id, items) => api.post('/exams/banks/' + id + '/items/import', { items }),
  editItem: (id, itemId, item) => api.patch('/exams/banks/' + id + '/items/' + itemId, item),
  removeItem: (id, itemId) => api.delete('/exams/banks/' + id + '/items/' + itemId),
  exportBank: (id) => api.get('/exams/banks/' + id + '/export', { responseType: 'blob' }),
  previewBankImport: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/exams/banks/import/preview', formData);
  },
  importBank: (formData) => api.post('/exams/banks/import', formData),
  draw: (plan, id) => id ? api.post('/exams/' + id + '/draw') : api.post('/exams/draw', plan),
  correct: (id, data) => api.patch('/exams/' + id + '/keys', data),
  regradeQuestion: (id, questionId) => api.post('/exams/' + id + '/keys/' + questionId + '/regrade'),
  list: (params) => api.get('/exams', { params }),
  get: (id, params) => api.get(`/exams/${id}`, { params }),
  create: (payload) => api.post('/exams', payload),
  update: (id, payload) => api.patch(`/exams/${id}`, payload),
  extractImportText: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/exams/import-text', formData);
  },
  uploadImage: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/exams/images', formData);
  },
  regrade: (id) => api.post(`/exams/${id}/regrade`),
  remove: (id) => api.delete(`/exams/${id}`),
  results: (id, params) => api.get(`/exams/${id}/attempts`, { params }),
  attemptDetail: (examId, attemptId) =>
    api.get(`/exams/${examId}/attempts/${attemptId}`),
  deleteAttempt: (examId, attemptId) =>
    api.delete(`/exams/${examId}/attempts/${attemptId}`),
  exportResults: (id, classId) =>
    api.get(`/exams/${id}/results/export`, {
      params: classId ? { classId } : undefined,
      responseType: 'blob',
    }),
};
