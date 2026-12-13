import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BankDetail } from './pages/teacher/QuestionBanksPage';
import './index.css';

const SECTION_PLAN = [
  { section: 'I', count: 24 },
  { section: 'II', count: 10 },
  { section: 'III', count: 6 },
];
const LEVEL_CYCLE = ['NB', 'TH', 'VD', 'VDC'];

const bank = {
  id: 'demo',
  name: 'Ngân hàng Tin học 12',
  subject: 'Tin học',
  updatedAt: new Date().toISOString(),
  items: SECTION_PLAN.flatMap(({ section, count }) =>
    Array.from({ length: count }, (_, index) => ({
      id: `${section}-${index}`,
      level: LEVEL_CYCLE[index % 4],
      active: true,
      topic: index % 4 === 0 ? 'Truy vấn SQL' : '',
      body: {
        section,
        content: `Câu ${index + 1} phần ${section}: nội dung mẫu về truy vấn SQL.`,
      },
    }))
  ),
};

function App() {
  const [level, setLevel] = useState('');
  const [section, setSection] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  return (
    <div className="mx-auto max-w-6xl p-4 sm:p-6">
      <BankDetail
        bank={bank}
        busy={false}
        level={level}
        section={section}
        query={query}
        page={page}
        pageSize={pageSize}
        onLevel={(value) => { setLevel(value); setPage(1); }}
        onSection={(value) => { setSection(value); setPage(1); }}
        onQuery={(value) => { setQuery(value); setPage(1); }}
        onPage={setPage}
        onPageSize={(value) => { setPageSize(value); setPage(1); }}
        onEdit={() => {}}
        onImport={() => {}}
        onAdd={() => {}}
        onCreateExam={() => {}}
        onEditItem={() => {}}
        onRemoveItem={() => {}}
        onToggle={() => {}}
      />
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
