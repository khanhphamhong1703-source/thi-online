import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Pencil, RefreshCw } from 'lucide-react';
import { examApi } from '../../api/exams';
import { getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';
import { LEVELS, OPTION_LETTERS, isValidShortAnswer } from '../../utils/examQuestions';
import { formatDateTime } from '../../utils/format';
import PageHeader from '../../components/PageHeader';
import LoadingState from '../../components/LoadingState';
import Button from '../../components/Button';
import Input from '../../components/Input';
import Modal from '../../components/Modal';
import MathText from '../../components/MathText';
import ConfirmDialog from '../../components/ConfirmDialog';
import BankAnswerFields from '../../components/teacher/BankAnswerFields';
import Pagination from '../../components/Pagination';

function keyText(question) {
  if (question.fullCredit) return 'Cộng đủ điểm';
  if (question.section === 'II') return question.statements.map(item => item.correct ? 'Đ' : 'S').join(' · ');
  if (question.section === 'III') return question.correctText;
  return OPTION_LETTERS[question.correctOption];
}

export default function ExamKeysPage() {
  const { id } = useParams();
  const toast = useToast();
  const [exam, setExam] = useState(null);
  const [editing, setEditing] = useState(null);
  const [updateBank, setUpdateBank] = useState(false);
  const [target, setTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    let active = true;
    setError('');
    examApi.get(id, { usage: 1 }).then(({ data }) => {
      if (active) setExam(data.data);
    }).catch(reason => {
      if (active) setError(getErrorMessage(reason));
    });
    return () => { active = false; };
  }, [id, version]);

  const save = async () => {
    if (!editing.fullCredit && editing.section === 'III' && !isValidShortAnswer(editing.correctText)) {
      return toast.error('Kiểm tra đáp án ngắn theo quy tắc 4 ô.');
    }
    setBusy(true);
    try {
      await examApi.correct(id, {
        questionId: editing.id, updatedAt: editing.updatedAt, fullCredit: editing.fullCredit,
        updateBank: updateBank && !editing.fullCredit,
        correctOption: editing.section === 'I' ? editing.correctOption : undefined,
        correctStatements: editing.section === 'II' ? editing.statements.map(item => item.correct) : undefined,
        correctText: editing.section === 'III' && !editing.fullCredit ? editing.correctText : undefined,
      });
      toast.success('Đã cập nhật đáp án cho ca thi');
      setEditing(null);
      setVersion(value => value + 1);
      if (editing.usage?.submitted) setTarget(editing);
    } catch (reason) {
      toast.error(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const regrade = async () => {
    setBusy(true);
    try {
      const { data } = await examApi.regradeQuestion(id, target.id);
      toast.success('Đã chấm lại ' + data.data.regraded + ' bài');
      setTarget(null);
      setVersion(value => value + 1);
    } catch (reason) {
      toast.error(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className="surface p-5">{error} <Button onClick={() => setVersion(value => value + 1)}>Tải lại</Button></div>;
  if (!exam) return <LoadingState label="Đang tải đáp án..." />;
  const questions = exam.questions.filter(q => q.content.toLowerCase().includes(query.trim().toLowerCase()));
  const history = exam.keyHistory || [];
  return (
    <div className="space-y-4">
      <PageHeader title={'Đáp án · ' + exam.title} backTo={'/teacher/exams/' + id} />
      <div className="surface overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
          <div>
            <h2 className="font-semibold">Nguồn đã chốt · {exam.questions.length} câu</h2>
            <p className="mt-1 text-xs text-slate-500">Đáp án theo thứ tự gốc. Tỷ lệ đúng tính theo đáp án hiện tại.</p>
          </div>
          <Input className="w-full sm:max-w-xs" placeholder="Tìm câu hỏi..." value={query}
            onChange={event => { setQuery(event.target.value); setPage(1); }} />
        </div>
        {!questions.length && <p className="p-6 text-sm">Chưa có câu hỏi phù hợp.</p>}
        <div className="divide-y">
          {questions.slice((page - 1) * 15, page * 15).map(question => {
            const stats = question.usage;
            const changes = history.filter(item => item.questionId === question.id);
            return (
              <article className="flex flex-wrap items-center justify-between gap-4 p-5 text-sm" key={question.id}>
                <div className="min-w-0 flex-1 basis-64">
                  <p className="mb-1 text-xs text-slate-500">
                    Phần {question.section} · {LEVELS[question.level]} · {stats?.seen || 0} lượt gặp
                    {stats?.submitted > 0 && ' · ' + Math.round(stats.correct / stats.submitted * 100) + '% đúng'}
                  </p>
                  <div className="break-words"><MathText value={question.content} /></div>
                  <p className="mt-2 font-semibold text-brand-700">Đáp án · {keyText(question)}</p>
                  {changes.length > 0 && (
                    <details className="mt-2 text-xs text-slate-600">
                      <summary className="cursor-pointer">Lịch sử sửa đáp án ({changes.length})</summary>
                      {changes.map(item => <p key={item.at}>{formatDateTime(item.at)} · {item.before} → {item.after}
                        {item.updateBank && ' · Đã sửa cả ngân hàng'}</p>)}
                    </details>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" icon={Pencil}
                    onClick={() => { setEditing(question); setUpdateBank(false); }}>Sửa đáp án</Button>
                  <Button size="sm" icon={RefreshCw} disabled={!stats?.submitted}
                    onClick={() => setTarget(question)}>Chấm lại</Button>
                </div>
              </article>
            );
          })}
        </div>
        <Pagination page={page} onChange={setPage} totalPages={Math.ceil(questions.length / 15)}
          total={questions.length} limit={15} />
      </div>
      {editing && (
        <Modal open size="lg" title="Sửa đáp án" onClose={busy ? undefined : () => setEditing(null)}
          description="Lượt đang làm sẽ được chấm theo đáp án mới khi nộp. Bài đã nộp cần chấm lại."
          footer={<Button loading={busy} onClick={save}>Lưu đáp án</Button>}>
          <div className="space-y-4 text-sm">
            <MathText value={editing.content} />
            {editing.imageUrl && <img src={editing.imageUrl} alt="Minh họa" className="max-h-52" />}
            {!editing.fullCredit && (
              <BankAnswerFields question={editing} readOnlyPrompt onChange={patch => setEditing({ ...editing, ...patch })} />
            )}
            <label className="flex items-center gap-2 border-t pt-3">
              <input type="checkbox" checked={editing.fullCredit} onChange={event => setEditing({ ...editing, fullCredit: event.target.checked })} />
              Hủy câu lỗi và cộng đủ điểm cho mọi lượt gặp câu này
            </label>
            {!editing.fullCredit && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={updateBank} onChange={event => setUpdateBank(event.target.checked)} />
                Cập nhật cả đáp án gốc trong ngân hàng
              </label>
            )}
          </div>
        </Modal>
      )}
      <ConfirmDialog open={Boolean(target)} title="Chấm lại các bài đã gặp câu này?"
        description={'Có ' + (target?.usage?.submitted || 0) + ' bài đã nộp. Hệ thống sẽ tính lại điểm câu này theo đáp án mới.'}
        loading={busy} tone="primary" confirmLabel="Chấm lại" cancelLabel="Để sau"
        onClose={() => setTarget(null)} onConfirm={regrade} />
    </div>
  );
}
