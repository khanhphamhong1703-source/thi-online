import Modal from '../Modal';
import Badge from '../Badge';
import Button from '../Button';
import MathText from '../MathText';
import { SECTION_TITLES } from '../../utils/exam';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];

function PreviewQuestion({ question, index, total }) {
  const section = question.section || 'I';
  const sectionTitle = SECTION_TITLES[section] || '';
  const options = Array.isArray(question.options) ? question.options : [];
  const statements = Array.isArray(question.statements) ? question.statements : [];

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="neutral">
            Phần {section}
            {sectionTitle ? ` - ${sectionTitle}` : ''}
          </Badge>
          <Badge variant="info">
            Câu {index + 1}/{total}
          </Badge>
        </div>
        <span className="text-sm text-slate-500">{question.points} điểm</span>
      </div>

      <h3 className="mt-4 text-base font-semibold leading-7 text-slate-900">
        <MathText value={question.content} />
      </h3>

      {question.imageUrl ? (
        <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
          <img
            src={question.imageUrl}
            alt="Hình minh họa cho câu hỏi"
            className="mx-auto max-h-[420px] w-auto max-w-full object-contain"
            loading="lazy"
          />
        </div>
      ) : null}

      {section === 'I' ? (
        <div className="mt-4 space-y-2.5">
          {options.map((option, optionIndex) => (
            <div
              key={optionIndex}
              className="flex w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-bold text-slate-500">
                {OPTION_LETTERS[optionIndex]}
              </span>
              <span className="pt-1 text-sm leading-6 text-slate-700">
                <MathText value={typeof option === 'string' ? option : option?.text} />
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {section === 'II' ? (
        <div className="mt-4 space-y-2">
          {statements.map((statement, statementIndex) => (
            <div
              key={statementIndex}
              className="rounded-xl border border-slate-200 bg-white p-3.5"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-600">
                  {statementIndex + 1}
                </span>
                <p className="flex-1 pt-0.5 text-sm leading-6 text-slate-700">
                  <MathText value={statement?.content} />
                </p>
              </div>
              <div className="mt-2.5 flex gap-2 pl-10">
                <span className="min-w-20 rounded-lg border border-slate-200 bg-white px-4 py-2 text-center text-sm font-medium text-slate-400">
                  Đúng
                </span>
                <span className="min-w-20 rounded-lg border border-slate-200 bg-white px-4 py-2 text-center text-sm font-medium text-slate-400">
                  Sai
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {section === 'III' ? (
        <div className="mt-4">
          <p className="text-sm font-medium text-slate-700">Điền đáp án vào 4 ô</p>
          <div className="mt-2.5 flex gap-2">
            {Array.from({ length: 4 }, (_, boxIndex) => (
              <span
                key={boxIndex}
                className="flex h-14 w-14 items-center justify-center rounded-xl border-2 border-slate-300 bg-white text-2xl font-bold text-slate-300"
              >
                {boxIndex + 1}
              </span>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Ô 1: dấu “-” hoặc 0–9; ô 2–3: dấu “,” hoặc 0–9; ô 4: 0–9.
          </p>
        </div>
      ) : null}
    </section>
  );
}

export default function ExamPreviewModal({ open, onClose, exam }) {
  const questions = exam?.questions || [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Xem trước đề thi"
      description={
        exam
          ? `${exam.title} · ${questions.length} câu · ${exam.durationMinutes} phút · học sinh thấy đúng bố cục này, đáp án đúng không hiển thị`
          : ''
      }
      size="2xl"
      footer={
        <Button variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      {questions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50 px-5 py-10 text-center text-sm text-slate-500">
          Đề chưa có câu hỏi để xem trước.
        </div>
      ) : (
        <div className="space-y-4">
          {questions.map((question, index) => (
            <PreviewQuestion
              key={question.id || `${question.section}-${index}`}
              question={question}
              index={index}
              total={questions.length}
            />
          ))}
        </div>
      )}
    </Modal>
  );
}
