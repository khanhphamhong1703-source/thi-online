import api from './client';

export const examApi = {
  list: (params) => api.get('/exams', { params }),
  get: (id) => api.get(`/exams/${id}`),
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
