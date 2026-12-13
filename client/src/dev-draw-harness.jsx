import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import DrawMatrix from './components/teacher/DrawMatrix';
import { ToastProvider } from './contexts/ToastContext';
import './index.css';

const TOPICS = Array.from({ length: 14 }, (_, index) => `Bài ${index + 1}`);
const topicAvailable = {};
for (const topic of TOPICS) {
  topicAvailable[`I|NB|${topic}`] = 2;
  topicAvailable[`I|TH|${topic}`] = 1;
  topicAvailable[`II|VD|${topic}`] = 1;
  topicAvailable[`III|VDC|${topic}`] = 1;
}
const banks = [
  {
    id: 'bank-1',
    name: 'Ngân hàng Tin học 12',
    subject: 'Tin học',
    topics: TOPICS,
    untagged: 2,
    available: {
      INB: 28,
      ITH: 14,
      IIVD: 14,
      IIIVDC: 14,
    },
    topicAvailable,
    count: 70,
  },
];

const initialPlan = {
  bankId: 'bank-1',
  points: { I: 0.5, III: 1 },
  groups: [
    {
      id: 'group-1',
      label: 'Bài 9–14',
      topics: TOPICS.slice(8),
      rules: [
        { section: 'I', level: 'NB', count: 6 },
        { section: 'I', level: 'TH', count: 4 },
        { section: 'II', level: 'VD', count: 2 },
      ],
    },
    {
      id: 'group-2',
      label: 'Bài 1–8',
      topics: TOPICS.slice(0, 8),
      rules: [
        { section: 'I', level: 'NB', count: 2 },
        { section: 'II', level: 'VD', count: 1 },
      ],
    },
  ],
};

function App() {
  const [plan, setPlan] = useState(initialPlan);
  const [scores, setScores] = useState(['0.1', '0.25', '0.5', '1']);

  return (
    <ToastProvider>
      <div className="mx-auto max-w-5xl p-4 sm:p-6">
        <DrawMatrix
          banks={banks}
          plan={plan}
          onChange={setPlan}
          scores={scores}
          onScore={(index, value) =>
            setScores(current => current.map((score, i) => (i === index ? value : score)))
          }
          frozen={false}
          title="Đề Tin học học kỳ"
          duration={45}
        />
      </div>
    </ToastProvider>
  );
}

createRoot(document.getElementById('root')).render(<App />);
