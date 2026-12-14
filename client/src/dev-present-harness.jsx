import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import ExamPresentPage from './pages/teacher/ExamPresentPage';
import { ToastProvider } from './contexts/ToastContext';
import api from './api/client';
import './index.css';

const ended = new URLSearchParams(window.location.search).get('ended') === '1';

const exam = {
  id: 'demo-exam',
  accessCode: 'A7K2Q9',
  title: 'Kiểm tra giữa kỳ I - Tin học 12',
  subject: 'Tin học',
  durationMinutes: 45,
  closeAt: new Date(Date.now() + (ended ? -60000 : 22 * 60000)).toISOString(),
};

api.defaults.adapter = async (config) => ({
  data: { success: true, data: exam },
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});

function App() {
  return (
    <ToastProvider>
      <MemoryRouter initialEntries={['/teacher/present/demo-exam']}>
        <Routes>
          <Route path="/teacher/present/:id" element={<ExamPresentPage />} />
        </Routes>
      </MemoryRouter>
    </ToastProvider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
