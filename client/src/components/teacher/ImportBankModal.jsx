import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { examApi } from '../../api/exams';
import { getErrorMessage } from '../../api/client';
import { LEVELS } from '../../utils/examQuestions';
import { SECTION_TITLES } from '../../utils/exam';
import Modal from '../Modal';
import Button from '../Button';
import Badge from '../Badge';
import Input from '../Input';
import FormField from '../FormField';
import MathText from '../MathText';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const SECTION_TONE = { I: 'info', II: 'warning', III: 'active' };
const LEVEL_BADGE = { NB: 'neutral', TH: 'info', VD: 'warning', VDC: 'violet' };

function answerLabel(item) {
  const body = item.body;
  if (body.section === 'I') return 'ABCD'[body.correctOption] || '—';
  if (body.section === 'II') {
    return (body.statements || []).map((statement) => (statement.correct ? 'Đ' : 'S')).join(', ');
  }
  return body.correctText || '—';
}

export default function ImportBankModal({ open, bank = null, onClose, onDone }) {
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [name, setName] = useState('');
  const [subject, setSubject] = useState('');
  const inputRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setFile(null);
    setFileName('');
    setPreview(null);
    setError('');
    setUploading(false);
    setSaving(false);
    setDragging(false);
    setName('');
    setSubject('');
    if (inputRef.current) inputRef.current.value = '';
  }, [open, bank?.id]);

  const clearFile = () => {
    setFile(null);
    setFileName('');
    setPreview(null);
    setError('');
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleFile = async (picked) => {
    if (!picked) return;
    if (!/\.xlsx$/i.test(picked.name)) {
      setError('Chỉ chấp nhận file Excel .xlsx');
      return;
    }
    if (picked.size > MAX_FILE_SIZE) {
      setError('File vượt quá dung lượng tối đa 5MB');
      return;
    }

    setUploading(true);
    setError('');
    setPreview(null);
    setFile(null);
    setFileName(picked.name);
    try {
      const response = await examApi.previewBankImport(picked);
      const data = response.data.data;
      setFile(picked);
      setPreview(data);
      if (!bank) {
        setName((current) => current || data.name || '');
        setSubject((current) => current || data.subject || '');
      }
    } catch (reason) {
      setFileName('');
      setError(getErrorMessage(reason, 'Không đọc được file Excel'));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const submit = async () => {
    if (!file || !preview) return;
    if (!bank && (!name.trim() || !subject.trim())) {
      setError('Nhập tên ngân hàng và môn học trước khi nhập câu hỏi.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const formData = new FormData();
      formData.append('file', file);
      if (bank) {
        formData.append('bankId', bank.id);
      } else {
        formData.append('name', name.trim());
        formData.append('subject', subject.trim());
      }
      const response = await examApi.importBank(formData);
      onDone(response.data.data);
    } catch (reason) {
      setError(getErrorMessage(reason, 'Không nhập được ngân hàng'));
    } finally {
      setSaving(false);
    }
  };

  const summary = preview?.summary;
  const validCount = preview?.items?.length || 0;
  const busy = uploading || saving;

  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={bank ? 'Nhập câu hỏi từ Excel' : 'Nhập ngân hàng từ Excel'}
      description="Chọn file .xlsx xuất từ ngân hàng; có thể xoá dữ liệu và giữ dòng tiêu đề để làm mẫu. Chỉ câu hợp lệ được thêm, câu trùng tự bỏ qua."
      size="2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Hủy</Button>
          <Button onClick={submit} loading={saving} icon={Upload}
            disabled={!validCount || busy || (!bank && (!name.trim() || !subject.trim()))}>
            {validCount ? `Nhập ${validCount} câu` : 'Nhập ngân hàng'}
          </Button>
        </>
      }
    >
      {bank ? (
        <div className="mb-4 flex items-start gap-2 rounded-xl border border-brand-100 bg-brand-50/60 px-3 py-2.5 text-sm text-brand-800">
          <Database className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Thêm câu vào ngân hàng <b>{bank.name}</b>. Câu đã có trong ngân hàng sẽ được bỏ qua.</span>
        </div>
      ) : null}

      {!preview && !uploading ? (
        <div
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            handleFile(event.dataTransfer.files?.[0]);
          }}
          className={dragging
            ? 'rounded-xl border-2 border-dashed border-brand-400 bg-brand-50/60 p-6'
            : 'rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-6'}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="hidden"
            onChange={(event) => handleFile(event.target.files?.[0])}
          />
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="focus-ring flex w-full flex-col items-center gap-2 rounded-lg px-4 py-8 text-center transition hover:bg-white"
          >
            <FileSpreadsheet className="h-8 w-8 text-brand-500" />
            <span className="text-sm font-semibold text-slate-800">Chọn file Excel .xlsx</span>
            <span className="text-xs text-slate-500">Hoặc kéo thả file vào đây · tối đa 5 MB</span>
          </button>
        </div>
      ) : null}

      {uploading ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-10 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> Đang đọc file Excel...
        </div>
      ) : null}

      {error ? (
        <div className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          {error}
        </div>
      ) : null}

      {preview ? (
        <div className="mt-1 space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
            <span className="inline-flex min-w-0 items-center gap-2 text-sm text-slate-700">
              <FileSpreadsheet className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="truncate">{fileName}</span>
            </span>
            <div className="ml-auto flex items-center gap-1">
              <Button variant="ghost" size="sm" onClick={() => inputRef.current?.click()} disabled={busy}>
                Chọn file khác
              </Button>
              <Button variant="ghost" size="sm" icon={X} onClick={clearFile} disabled={busy} aria-label="Bỏ file" />
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              className="hidden"
              onChange={(event) => handleFile(event.target.files?.[0])}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="neutral">{summary.total} câu</Badge>
            <Badge variant="active"><CheckCircle2 className="mr-1 inline h-3 w-3" />{summary.valid} hợp lệ</Badge>
            {summary.invalid > 0 ? <Badge variant="invalid">{summary.invalid} lỗi</Badge> : null}
            {summary.duplicates > 0 ? <Badge variant="warning">{summary.duplicates} trùng</Badge> : null}
          </div>

          {!bank ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Tên ngân hàng" htmlFor="import-bank-name" required>
                <Input id="import-bank-name" value={name} maxLength={160}
                  placeholder="Ví dụ: Toán 12 – Ôn thi tốt nghiệp"
                  onChange={(event) => setName(event.target.value)} />
              </FormField>
              <FormField label="Môn học" htmlFor="import-bank-subject" required>
                <Input id="import-bank-subject" value={subject} maxLength={100}
                  placeholder="Ví dụ: Toán"
                  onChange={(event) => setSubject(event.target.value)} />
              </FormField>
            </div>
          ) : null}

          {validCount ? (
            <div>
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Câu hỏi sẽ được nhập
              </p>
              <div className="max-h-80 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-2.5">
                {preview.items.map((item) => (
                  <article key={item.rowNumber} className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="text-[11px] font-semibold text-slate-400">Dòng {item.rowNumber}</span>
                      <Badge variant={SECTION_TONE[item.body.section]}>
                        Phần {item.body.section} · {SECTION_TITLES[item.body.section]}
                      </Badge>
                      <Badge variant={LEVEL_BADGE[item.level]}>{LEVELS[item.level]}</Badge>
                      {item.topic ? <span className="truncate text-xs text-slate-500">{item.topic}</span> : null}
                      {item.active ? null : <Badge variant="neutral">Tạm ngưng</Badge>}
                    </div>
                    <div className="mt-1.5 break-words text-sm text-slate-800">
                      <MathText value={item.body.content} />
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Đáp án: <span className="font-semibold text-slate-700">{answerLabel(item)}</span>
                    </p>
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
              File không có câu hợp lệ nào để nhập.
            </p>
          )}

          {preview.errors.length ? (
            <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-rose-700">
                <AlertCircle className="h-4 w-4" />
                {preview.errors.length} dòng lỗi không được nhập
              </p>
              <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto text-xs leading-5 text-rose-700">
                {preview.errors.map((row) => (
                  <li key={row.rowNumber}>
                    <b>Dòng {row.rowNumber}:</b> {row.errors.join('; ')}
                    {row.content ? <span className="text-rose-500"> — {row.content}</span> : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {preview.duplicates.length ? (
            <p className="text-xs text-amber-700">
              {preview.duplicates.length} câu trùng nội dung trong file sẽ được bỏ qua.
            </p>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}
