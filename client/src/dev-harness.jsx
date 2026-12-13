import { createRoot } from 'react-dom/client';
import MathText from './components/MathText';
import './index.css';

const sample = `Cho hàm số $y=x^2$ và các dòng sau:
Dòng thứ hai có **chữ đậm** và *chữ nghiêng*, cùng \`inline code\`.

Đoạn cách một dòng phía trên.

\`\`\`js
function tong(a, b) {
  return a + b;
}
\`\`\`

| Khái niệm | Giá trị |
| :--- | ---: |
| Hàm số | $y=x^2$ |
| Nghiệm | **0** |

Kết thúc bằng ~~chữ gạch~~.`;

function App() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-6">
      <div>
        <p className="text-xs font-semibold uppercase text-slate-400">Câu hỏi (MathText)</p>
        <h2 className="mt-2 text-lg font-normal leading-8 text-slate-900 sm:text-xl">
          <MathText value={sample} />
        </h2>
      </div>
      <button
        type="button"
        className="flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-left"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
          A
        </span>
        <span className="pt-1 text-sm leading-6 text-slate-700">
          <MathText value={'Đáp án có **đậm**, *nghiêng*, $x^2$ và\ndòng mới.'} />
        </span>
      </button>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
