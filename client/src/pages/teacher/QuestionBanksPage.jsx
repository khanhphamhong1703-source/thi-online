import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ClipboardList,
  Database,
  Download,
  FileSpreadsheet,
  FileUp,
  ImagePlus,
  Loader2,
  Pencil,
  Plus,
  SearchX,
  Trash2,
  X,
} from 'lucide-react';
import { examApi } from '../../api/exams';
import { downloadBlob, getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';
import { LEVELS, SECTIONS, blankQuestion, isValidShortAnswer } from '../../utils/examQuestions';
import { SECTION_TITLES } from '../../utils/exam';
import { prepareImageForUpload } from '../../utils/imageUpload';
import { cx, formatDate } from '../../utils/format';
import Button from '../../components/Button';
import Modal from '../../components/Modal';
import Input from '../../components/Input';
import Textarea from '../../components/Textarea';
import Select from '../../components/Select';
import PageHeader from '../../components/PageHeader';
import LoadingState from '../../components/LoadingState';
import ConfirmDialog from '../../components/ConfirmDialog';
import Pagination from '../../components/Pagination';
import SearchInput from '../../components/SearchInput';
import Badge from '../../components/Badge';
import EmptyState from '../../components/EmptyState';
import FormField from '../../components/FormField';
import MathText from '../../components/MathText';
import ImportQuestionsModal from '../../components/teacher/ImportQuestionsModal';
import ImportBankModal from '../../components/teacher/ImportBankModal';
import BankAnswerFields from '../../components/teacher/BankAnswerFields';

const PAGE_SIZE = 15;
const PAGE_SIZE_OPTIONS = [10, 15, 20, 50, 100];
const SECTION_TONE = { I: 'info', II: 'warning', III: 'active' };
const LEVEL_DOT = { NB: 'bg-slate-400', TH: 'bg-blue-500', VD: 'bg-amber-500', VDC: 'bg-violet-500' };
const LEVEL_BADGE = { NB: 'neutral', TH: 'info', VD: 'warning', VDC: 'violet' };

function emptyBody(section) {
  const { options, statements } = blankQuestion(section);
  return {
    section, content: '', options, points: 1, imageUrl: '',
    ...(section === 'I' && { correctOption: null }),
    ...(section === 'II' && { statements: statements.map(() => ({ content: '', correct: null })) }),
    ...(section === 'III' && { correctText: '' }),
  };
}

function importedItem(question) {
  const { section, content, options, correctOption, statements, correctText, level } = question;
  const body = { ...emptyBody(section), content, options };
  body.points = Number(question.points) > 0 ? Number(question.points) : 1;
  if (section === 'I') body.correctOption = correctOption;
  if (section === 'II') body.statements = statements;
  if (section === 'III') body.correctText = correctText;
  return { level, body, active: true, topic: question.topic || '' };
}

function bankLevelCount(bank, level) {
  return SECTIONS.reduce((sum, section) => sum + (bank.available[section + level] || 0), 0);
}

function ActiveSwitch({ active, disabled, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={active}
      aria-label={active ? 'Tạm ngưng câu này' : 'Bật lại câu này'}
      title={active ? 'Đang được rút vào đề — bấm để tạm ngưng' : 'Đang tạm ngưng — bấm để bật lại'}
      disabled={disabled}
      onClick={onChange}
      className="focus-ring inline-flex items-center gap-2 rounded-full px-1.5 py-1 text-xs font-medium text-slate-500 transition hover:text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span className={cx('relative h-5 w-9 shrink-0 rounded-full transition-colors', active ? 'bg-emerald-500' : 'bg-slate-300')}>
        <span className={cx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all', active ? 'left-[18px]' : 'left-0.5')} />
      </span>
      {active ? 'Đang dùng' : 'Tạm ngưng'}
    </button>
  );
}

function BankCard({ bank }) {
  const active = Object.values(bank.available).reduce((sum, value) => sum + value, 0);
  const percent = bank.count ? Math.round((active / bank.count) * 100) : 0;
  return (
    <Link
      to={'/teacher/banks/' + bank.id}
      className="focus-ring group flex flex-col rounded-xl border border-slate-200 bg-white p-4 transition hover:border-brand-300 hover:shadow-card"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Database className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-semibold text-slate-900 group-hover:text-brand-700" title={bank.name}>
            {bank.name}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {bank.subject} · {bank.count} câu
            {bank.count > active ? ' · ' + (bank.count - active) + ' tạm ngưng' : ''}
          </p>
        </div>
        <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-slate-300 transition-all group-hover:translate-x-0.5 group-hover:text-brand-600" />
      </div>

      <div className="mt-4 rounded-lg bg-slate-50 p-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-slate-600">Câu đang dùng theo mức độ</span>
          <span className="font-semibold text-slate-700">{active}/{bank.count}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
          <div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: percent + '%' }} />
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2">
          {Object.entries(LEVELS).map(([key, name]) => {
            const count = bankLevelCount(bank, key);
            return (
              <div key={key} className="text-center">
                <p className="truncate text-xs leading-4 text-slate-600" title={name}>{name}</p>
                <p className={cx('text-sm font-semibold tabular-nums', count ? 'text-slate-900' : 'text-slate-500')}>
                  {count}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      <p className="mt-3 text-xs text-slate-500">Cập nhật {formatDate(bank.updatedAt)}</p>
    </Link>
  );
}

export default function QuestionBanksPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [togglingId, setTogglingId] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importingBank, setImportingBank] = useState(false);
  const [exportingBank, setExportingBank] = useState(false);
  const [editing, setEditing] = useState(null);
  const [draft, setDraft] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [removingBank, setRemovingBank] = useState(false);
  const [deletingBank, setDeletingBank] = useState(false);
  const [level, setLevel] = useState('');
  const [section, setSection] = useState('');
  const [query, setQuery] = useState('');
  const [bankQuery, setBankQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [uploading, setUploading] = useState(false);
  const imageInput = useRef(null);

  useEffect(() => {
    let active = true;
    setError('');
    setData(null);
    const request = id ? examApi.bank(id) : examApi.banks();
    request.then(response => {
      if (active) setData(response.data.data);
    }).catch(reason => {
      if (active) setError(getErrorMessage(reason));
    });
    return () => { active = false; };
  }, [id, version]);

  const reload = () => setVersion(value => value + 1);
  const mergeBank = patch => setData(current => (
    current && !Array.isArray(current) ? { ...current, ...patch } : current
  ));
  const replaceItem = item => setData(current => ({
    ...current,
    updatedAt: new Date().toISOString(),
    items: current.items.map(entry => (entry.id === item.id ? item : entry)),
  }));
  const dropItem = itemId => setData(current => ({
    ...current,
    updatedAt: new Date().toISOString(),
    items: current.items.filter(entry => entry.id !== itemId),
  }));
  // Đồng bộ ngầm sau khi thêm câu: danh sách đang xem không bị thay bằng màn hình tải.
  const syncBank = async () => {
    if (!id) return;
    setSyncing(true);
    setSyncError(false);
    try {
      const response = await examApi.bank(id);
      setData(response.data.data);
    } catch (reason) {
      setSyncError(true);
      toast.error(getErrorMessage(reason, 'Đã lưu nhưng chưa tải lại được danh sách câu hỏi'));
    } finally {
      setSyncing(false);
    }
  };

  const submitBank = async event => {
    event.preventDefault();
    setBusy(true);
    try {
      const response = await examApi.saveBank(id, editing);
      const saved = response.data.data;
      toast.success('Đã lưu ngân hàng');
      if (!id) {
        navigate('/teacher/banks/' + saved.id);
        return;
      }
      mergeBank({ name: saved.name, subject: saved.subject, updatedAt: saved.updatedAt });
      setEditing(null);
    } catch (reason) {
      toast.error(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const updateBody = patch => setDraft(current => ({ ...current, body: { ...current.body, ...patch } }));
  const upload = async file => {
    if (!file) return;
    setUploading(true);
    try {
      const response = await examApi.uploadImage(await prepareImageForUpload(file));
      updateBody({ imageUrl: response.data.data.url });
    } catch (reason) {
      toast.error(reason.response ? getErrorMessage(reason) : reason.message);
    } finally {
      setUploading(false);
      if (imageInput.current) imageInput.current.value = '';
    }
  };

  const submitQuestion = async event => {
    event.preventDefault();
    const { body } = draft;
    if (body.section === 'II' && body.statements.some(item => typeof item.correct !== 'boolean')) {
      return toast.error('Chọn Đúng hoặc Sai cho cả bốn ý.');
    }
    if (body.section === 'III' && !isValidShortAnswer(body.correctText)) {
      return toast.error('Đáp án ngắn chưa hợp lệ.');
    }
    const isNew = !draft.id;
    const tempId = isNew ? 'temp-' + Date.now() : null;
    if (isNew) {
      setData(current => ({
        ...current,
        updatedAt: new Date().toISOString(),
        items: [{ ...draft, id: tempId }, ...current.items],
      }));
      setDraft(null);
      setPage(1);
    }
    setBusy(true);
    try {
      if (isNew) {
        await examApi.addItems(id, [draft]);
        toast.success('Đã thêm câu hỏi');
        await syncBank();
      } else {
        const response = await examApi.editItem(id, draft.id, draft);
        replaceItem(response.data.data);
        toast.success('Đã sửa câu hỏi');
        setDraft(null);
      }
    } catch (reason) {
      if (tempId) dropItem(tempId);
      toast.error(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const importQuestions = async questions => {
    const payload = questions.map(importedItem);
    const stamp = Date.now();
    const tempIds = payload.map((item, index) => 'temp-' + stamp + '-' + index);
    setData(current => ({
      ...current,
      updatedAt: new Date().toISOString(),
      items: [
        ...payload.map((item, index) => ({ ...item, id: tempIds[index] })),
        ...current.items,
      ],
    }));
    setImporting(false);
    setPage(1);
    setBusy(true);
    try {
      let added = 0;
      let skipped = 0;
      for (let start = 0; start < payload.length; start += 500) {
        const response = await examApi.importItems(id, payload.slice(start, start + 500));
        added += response.data.data.added;
        skipped += response.data.data.skipped;
      }
      if (added) toast.success('Đã thêm ' + added + ' câu' + (skipped ? ', bỏ qua ' + skipped + ' câu trùng' : ''));
      else toast.info('Các câu này đã có trong ngân hàng');
      await syncBank();
    } catch (reason) {
      await syncBank();
      toast.error(getErrorMessage(reason));
    } finally {
      setBusy(false);
    }
  };

  const exportBankFile = async () => {
    setExportingBank(true);
    try {
      const response = await examApi.exportBank(id);
      const safeName = String(data?.name || 'ngan-hang')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/gi, 'd')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'ngan-hang';
      downloadBlob(response.data, 'ngan-hang-' + safeName + '.xlsx');
      toast.success('Đã xuất ngân hàng ra Excel');
    } catch (reason) {
      toast.error(getErrorMessage(reason, 'Không xuất được ngân hàng'));
    } finally {
      setExportingBank(false);
    }
  };

  const finishBankImport = result => {
    setImportingBank(false);
    const skipped = result.skipped ? ', bỏ qua ' + result.skipped + ' câu trùng' : '';
    if (result.added) toast.success('Đã nhập ' + result.added + ' câu' + skipped);
    else toast.info('Không có câu mới để nhập');
    if (!id) navigate('/teacher/banks/' + result.id);
    else syncBank();
  };

  const deleteQuestion = async () => {
    if (!removing) return;
    const item = removing;
    setRemoving(null);
    setDeletingId(item.id);
    try {
      await examApi.removeItem(id, item.id);
      dropItem(item.id);
      toast.success('Đã xóa câu hỏi');
    } catch (reason) {
      toast.error(getErrorMessage(reason));
    } finally {
      setDeletingId(null);
    }
  };

  const toggleQuestion = async item => {
    setTogglingId(item.id);
    try {
      const response = await examApi.editItem(id, item.id, { ...item, active: !item.active });
      replaceItem(response.data.data);
      toast.success(item.active ? 'Đã tạm ngưng câu hỏi' : 'Đã bật lại câu hỏi');
    } catch (reason) {
      toast.error(getErrorMessage(reason));
    } finally {
      setTogglingId(null);
    }
  };

  const deleteBank = async () => {
    setDeletingBank(true);
    try {
      const response = await examApi.removeBank(id);
      const removed = response.data.data;
      toast.success(
        'Đã xóa ngân hàng' + (removed.questions ? ' và ' + removed.questions + ' câu hỏi' : '')
      );
      navigate('/teacher/banks');
    } catch (reason) {
      toast.error(getErrorMessage(reason));
    } finally {
      setDeletingBank(false);
    }
  };

  if (error) return <div className="surface p-5">{error} <Button onClick={reload}>Thử lại</Button></div>;
  if (!data || (id ? data.id !== id : !Array.isArray(data))) return <LoadingState label="Đang tải ngân hàng..." />;

  const levelOptions = Object.entries(LEVELS).map(([key, name]) => <option key={key} value={key}>{name}</option>);
  const sectionOptions = SECTIONS.map(key => <option key={key} value={key}>{SECTION_TITLES[key]}</option>);
  const closeDraft = () => {
    setDraft(null);
    setUploading(false);
  };
  const normalizedBankQuery = bankQuery.trim().toLowerCase();
  const visibleBanks = Array.isArray(data)
    ? data.filter(bank => (bank.name + ' ' + bank.subject).toLowerCase().includes(normalizedBankQuery))
    : [];

  return (
    <div className="space-y-5">
      <PageHeader title={id ? data.name : 'Ngân hàng câu hỏi'} backTo={id ? '/teacher/banks' : undefined} />
      {!id ? (
        <div className="surface overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <SearchInput
              value={bankQuery}
              onChange={event => setBankQuery(event.target.value)}
              placeholder="Tìm theo tên ngân hàng, môn học..."
              className="w-full sm:max-w-sm"
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" icon={FileUp} onClick={() => setImportingBank(true)}>
                Nhập ngân hàng
              </Button>
              <Button icon={Plus} onClick={() => setEditing({ name: '', subject: '' })}>Tạo ngân hàng</Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 text-sm text-slate-500 sm:px-5">
            <span>Tổng <b className="font-semibold text-slate-800">{data.length}</b> ngân hàng</span>
            <span><b className="font-semibold text-slate-800">{data.reduce((sum, bank) => sum + bank.count, 0)}</b> câu hỏi</span>
            <span>
              <b className="font-semibold text-slate-800">
                {data.reduce((sum, bank) => sum + Object.values(bank.available).reduce((a, b) => a + b, 0), 0)}
              </b> câu đang sử dụng
            </span>
          </div>
          {!data.length ? (
            <EmptyState
              icon={Database}
              title="Chưa có ngân hàng câu hỏi"
              description="Ngân hàng lưu câu hỏi theo phần và mức độ để rút ngẫu nhiên thành đề thi cho lớp."
              action={<Button icon={Plus} onClick={() => setEditing({ name: '', subject: '' })}>Tạo ngân hàng</Button>}
            />
          ) : !visibleBanks.length ? (
            <EmptyState
              icon={Database}
              title="Không tìm thấy ngân hàng phù hợp"
              description={'Không có ngân hàng nào khớp với “' + bankQuery.trim() + '”.'}
              action={<Button variant="secondary" onClick={() => setBankQuery('')}>Xóa tìm kiếm</Button>}
            />
          ) : (
            <div className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
              {visibleBanks.map(bank => <BankCard key={bank.id} bank={bank} />)}
            </div>
          )}
        </div>
      ) : (
        <BankDetail
          bank={data}
          busy={busy}
          level={level}
          section={section}
          query={query}
          page={page}
          pageSize={pageSize}
          onLevel={value => { setLevel(value); setPage(1); }}
          onSection={value => { setSection(value); setPage(1); }}
          onQuery={value => { setQuery(value); setPage(1); }}
          onPage={setPage}
          onPageSize={value => { setPageSize(value); setPage(1); }}
          onEdit={() => setEditing({ name: data.name, subject: data.subject })}
          onImport={() => setImporting(true)}
          onImportExcel={() => setImportingBank(true)}
          onExport={exportBankFile}
          exporting={exportingBank}
          onAdd={() => setDraft({ level: level || 'NB', active: true, topic: '', body: emptyBody(section || 'I') })}
          onCreateExam={() => navigate('/teacher/exams/new?bank=' + id)}
          onEditItem={setDraft}
          onRemoveItem={setRemoving}
          onToggle={toggleQuestion}
          onDelete={() => setRemovingBank(true)}
          deletingId={deletingId}
          togglingId={togglingId}
          syncing={syncing}
          syncError={syncError}
          onSync={syncBank}
        />
      )}

      {editing && (
        <Modal
          open
          onClose={busy ? undefined : () => setEditing(null)}
          title={id ? 'Sửa ngân hàng' : 'Tạo ngân hàng'}
          description="Tên ngân hàng hiển thị khi chọn nguồn rút câu cho đề thi."
          footer={
            <>
              <Button variant="secondary" onClick={() => setEditing(null)} disabled={busy}>Hủy</Button>
              <Button form="bank-form" type="submit" loading={busy}>Lưu ngân hàng</Button>
            </>
          }
        >
          <form id="bank-form" className="space-y-4" onSubmit={submitBank}>
            <FormField label="Tên ngân hàng" htmlFor="bank-name" required hint="Ví dụ: Toán 12 – Ôn thi tốt nghiệp">
              <Input id="bank-name" required maxLength={160} value={editing.name}
                placeholder="Nhập tên ngân hàng"
                onChange={event => setEditing({ ...editing, name: event.target.value })} />
            </FormField>
            <FormField label="Môn học" htmlFor="bank-subject" required>
              <Input id="bank-subject" required maxLength={100} value={editing.subject}
                placeholder="Ví dụ: Toán"
                onChange={event => setEditing({ ...editing, subject: event.target.value })} />
            </FormField>
          </form>
        </Modal>
      )}
      {draft && (
        <Modal open size="lg" title={draft.id ? 'Sửa câu hỏi' : 'Thêm câu hỏi'}
          description={draft.id ? 'Đáp án sửa tại đây chỉ áp dụng cho các đề rút sau này.' : 'Câu hỏi được lưu vào ngân hàng và có thể rút ngay vào đề.'}
          onClose={busy ? undefined : closeDraft}
          footer={
            <>
              <Button variant="secondary" onClick={closeDraft} disabled={busy}>Hủy</Button>
              <Button form="bank-question" type="submit" loading={busy}>Lưu câu hỏi</Button>
            </>
          }>
          <form id="bank-question" className="space-y-4" onSubmit={submitQuestion}>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Dạng câu" htmlFor="question-section" hint={draft.id ? 'Không đổi được sau khi tạo.' : undefined}>
                <Select id="question-section" value={draft.body.section} disabled={Boolean(draft.id)}
                  onChange={event => setDraft({ ...draft, body: { ...emptyBody(event.target.value),
                    content: draft.body.content, imageUrl: draft.body.imageUrl } })}>{sectionOptions}</Select>
              </FormField>
              <FormField label="Mức độ" htmlFor="question-level">
                <Select id="question-level" value={draft.level}
                  onChange={event => setDraft({ ...draft, level: event.target.value })}>{levelOptions}</Select>
              </FormField>
            </div>
            <FormField label="Nhóm câu hỏi" htmlFor="question-topic" hint="Tùy chọn, dùng để chia nhóm khi rút câu. Ví dụ: Bài 9–14.">
              <Input id="question-topic" value={draft.topic} maxLength={160} placeholder="Ví dụ: Bài 9–14"
                onChange={event => setDraft({ ...draft, topic: event.target.value })} />
            </FormField>
            <FormField label="Nội dung câu hỏi" htmlFor="question-content" required hint="Công thức trong $...$. Hỗ trợ **đậm**, *nghiêng*, `mã`, ``` khối mã ```, bảng | ... |; xuống dòng được giữ nguyên.">
              <Textarea id="question-content" required rows={3} maxLength={2000} value={draft.body.content}
                placeholder="Nhập nội dung câu hỏi"
                onChange={event => updateBody({ content: event.target.value })} />
            </FormField>
            <FormField label="Ảnh minh họa" hint="JPG, PNG hoặc WebP, tối đa 8 MB.">
              {draft.body.imageUrl ? (
                <div className="overflow-hidden rounded-xl border border-slate-200">
                  <img className="max-h-52 w-full bg-slate-50 object-contain" src={draft.body.imageUrl} alt="Ảnh minh họa câu hỏi" />
                  <div className="flex justify-end gap-2 border-t border-slate-100 p-2">
                    <Button variant="ghost" size="sm" icon={ImagePlus} disabled={busy || uploading}
                      onClick={() => imageInput.current?.click()}>
                      {uploading ? 'Đang tải ảnh...' : 'Đổi ảnh'}
                    </Button>
                    <Button variant="ghost-danger" size="sm" icon={Trash2} disabled={busy || uploading}
                      onClick={() => updateBody({ imageUrl: '' })}>Gỡ ảnh</Button>
                  </div>
                </div>
              ) : (
                <button type="button" disabled={busy || uploading} onClick={() => imageInput.current?.click()}
                  className="focus-ring flex w-full flex-col items-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 py-6 text-center transition hover:border-brand-400 hover:bg-brand-50/40 disabled:cursor-not-allowed disabled:opacity-60">
                  <ImagePlus className="h-5 w-5 text-slate-400" />
                  <span className="text-sm font-medium text-slate-700">
                    {uploading ? 'Đang tải ảnh...' : 'Chọn ảnh minh họa'}
                  </span>
                  <span className="text-xs text-slate-500">JPG, PNG hoặc WebP</span>
                </button>
              )}
              <input ref={imageInput} type="file" className="hidden" accept="image/jpeg,image/png,image/webp"
                onChange={event => upload(event.target.files?.[0])} />
            </FormField>
            <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
              <BankAnswerFields question={draft.body} onChange={updateBody} />
            </div>
            <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl border border-slate-200 p-3.5">
              <span>
                <span className="block text-sm font-medium text-slate-800">Cho phép rút câu này</span>
                <span className="mt-0.5 block text-xs leading-5 text-slate-500">
                  Tắt để tạm ngưng: câu vẫn được lưu nhưng không được rút vào đề mới.
                </span>
              </span>
              <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600" checked={draft.active}
                onChange={event => setDraft({ ...draft, active: event.target.checked })} />
            </label>
          </form>
        </Modal>
      )}
      <ImportQuestionsModal open={importing} bankMode saving={busy} onClose={() => setImporting(false)}
        onImport={importQuestions} />
      <ImportBankModal open={importingBank} bank={id ? data : null}
        onClose={() => setImportingBank(false)} onDone={finishBankImport} />
      <ConfirmDialog open={Boolean(removing)} title="Xóa câu khỏi ngân hàng?"
        description="Các ca chưa chốt có thể thiếu câu sau khi xóa. Ca đã chốt tiếp tục sử dụng bản đã lưu."
        confirmLabel="Xóa câu" tone="danger" loading={Boolean(deletingId)}
        onClose={() => { if (!deletingId) setRemoving(null); }}
        onConfirm={deleteQuestion} />
      {id && !Array.isArray(data) && (
        <ConfirmDialog open={removingBank} title="Xóa ngân hàng câu hỏi?"
          description={
            'Toàn bộ ' + data.items.length + ' câu hỏi trong ngân hàng sẽ bị xoá vĩnh viễn. ' +
            'Đề đã bắt đầu vẫn giữ bản câu hỏi đã chốt; đề chưa bắt đầu phải đổi ngân hàng trước khi xoá.'
          }
          confirmLabel="Xóa ngân hàng" tone="danger" loading={deletingBank}
          onClose={() => { if (!deletingBank) setRemovingBank(false); }}
          onConfirm={deleteBank} />
      )}
    </div>
  );
}

export function BankDetail({
  bank, busy, level, section, query, page, pageSize,
  onLevel, onSection, onQuery, onPage, onPageSize,
  onEdit, onImport, onImportExcel, onExport, exporting = false,
  onAdd, onCreateExam, onEditItem, onRemoveItem, onToggle, onDelete = () => {},
  deletingId = null, togglingId = null, syncing = false, syncError = false, onSync = () => {},
}) {
  const items = (bank.items || []).filter(item =>
    (!level || level === item.level) && (!section || section === item.body.section) &&
    (item.body.content + ' ' + item.topic).toLowerCase().includes(query.trim().toLowerCase())
  );
  const activeItems = bank.items.filter(item => item.active);
  const activeCount = activeItems.length;
  const pausedCount = bank.items.length - activeCount;
  const totalPages = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const hasFilter = Boolean(query.trim() || level || section);
  const resetFilters = () => {
    onQuery('');
    onLevel('');
    onSection('');
  };
  const sectionSummary = SECTIONS.map(key => {
    const entries = activeItems.filter(item => item.body.section === key);
    return {
      key,
      total: entries.length,
      levels: Object.entries(LEVELS).map(([levelKey, name]) => ({
        key: levelKey,
        name,
        count: entries.filter(item => item.level === levelKey).length,
      })),
    };
  });

  return (
    <div className="surface overflow-hidden">
      <div className="flex flex-col gap-4 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <Database className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Badge variant="info">{bank.subject}</Badge>
              <span className="text-xs text-slate-500">Cập nhật {formatDate(bank.updatedAt)}</span>
            </div>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
              <span><b className="font-semibold text-slate-900">{bank.items.length}</b> câu</span>
              <span className="text-slate-300">·</span>
              <span><b className="font-semibold text-slate-900">{activeCount}</b> đang sử dụng</span>
              {pausedCount > 0 && (
                <>
                  <span className="text-slate-300">·</span>
                  <span className="text-amber-700">{pausedCount} tạm ngưng</span>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:justify-end">
          <Button variant="ghost" size="sm" icon={Pencil} onClick={onEdit}>Sửa</Button>
          <Button variant="secondary" size="sm" icon={FileUp} onClick={onImport}>Nhập Word/Text</Button>
          <Button variant="secondary" size="sm" icon={FileSpreadsheet} onClick={onImportExcel}>Nhập Excel</Button>
          <Button variant="secondary" size="sm" icon={Download} loading={exporting} onClick={onExport}>Xuất Excel</Button>
          <Button variant="secondary" size="sm" icon={Plus} onClick={onAdd}>Thêm câu hỏi</Button>
          <Button size="sm" icon={ClipboardList} disabled={!activeCount || busy} onClick={onCreateExam}
            title={activeCount ? 'Rút câu ngẫu nhiên từ ngân hàng để tạo đề' : 'Cần ít nhất một câu đang sử dụng'}>
            Tạo ca thi
          </Button>
          <span className="mx-1 hidden h-6 w-px bg-slate-200 lg:block" />
          <Button variant="ghost-danger" size="sm" icon={Trash2} disabled={busy} onClick={onDelete}
            title="Xóa toàn bộ ngân hàng và các câu hỏi bên trong">
            Xóa ngân hàng
          </Button>
        </div>
      </div>
      {!activeCount && (
        <p className="border-t border-amber-100 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 sm:px-5">
          Chưa có câu đang sử dụng — bật lại ít nhất một câu để rút đề.
        </p>
      )}
      <div className="border-t border-slate-100 bg-slate-50/50 p-4 sm:p-5">
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Cơ cấu câu đang sử dụng
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {sectionSummary.map(row => (
            <div key={row.key} className="rounded-xl border border-slate-200 bg-white p-3.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-900">Phần {row.key}</span>
                <span className="rounded-md bg-slate-50 px-2 py-0.5 text-xs font-semibold tabular-nums text-slate-700">
                  {row.total} câu
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">{SECTION_TITLES[row.key]}</p>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {row.levels.map(item => (
                  <Badge key={item.key} variant={LEVEL_BADGE[item.key]} title={item.name}>
                    <span className="font-bold tabular-nums">{item.count}</span>
                    {item.key}
                  </Badge>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="border-t border-slate-100 p-4">
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <SearchInput
            value={query}
            onChange={event => onQuery(event.target.value)}
            placeholder="Tìm theo nội dung, nhóm câu hỏi..."
            className="w-full lg:max-w-xs"
          />
          <div className="grid grid-cols-2 gap-2 lg:flex lg:w-auto">
            <Select className="w-full lg:w-44" aria-label="Lọc mức độ" value={level}
              onChange={event => onLevel(event.target.value)}>
              <option value="">Tất cả mức độ</option>{Object.entries(LEVELS).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </Select>
            <Select className="w-full lg:w-44" aria-label="Lọc dạng câu" value={section}
              onChange={event => onSection(event.target.value)}>
              <option value="">Tất cả dạng câu</option>{SECTIONS.map(key => <option key={key} value={key}>{SECTION_TITLES[key]}</option>)}
            </Select>
          </div>
          <div className="flex items-center justify-between gap-2 lg:ml-auto">
            <span className="text-xs text-slate-500">
              {syncError ? (
                <span className="inline-flex items-center gap-2 font-medium text-amber-700">
                  Danh sách có thể chưa cập nhật.
                  <button type="button" onClick={onSync} disabled={syncing}
                    className="focus-ring rounded font-semibold underline underline-offset-2 disabled:opacity-60">
                    Tải lại
                  </button>
                </span>
              ) : syncing ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="h-3 w-3 animate-spin" /> Đang cập nhật...
                </span>
              ) : hasFilter
                ? items.length + '/' + bank.items.length + ' câu phù hợp'
                : bank.items.length + ' câu hỏi'}
            </span>
            {hasFilter && <Button variant="ghost" size="sm" icon={X} onClick={resetFilters}>Xóa lọc</Button>}
          </div>
        </div>
      </div>
      {!items.length ? (
        hasFilter ? (
          <EmptyState
            icon={SearchX}
            title="Không tìm thấy câu phù hợp"
            description="Thử từ khóa khác hoặc bỏ bộ lọc mức độ, dạng câu."
            action={<Button variant="secondary" icon={X} onClick={resetFilters}>Xóa lọc</Button>}
          />
        ) : (
          <EmptyState
            icon={Database}
            title="Ngân hàng chưa có câu hỏi"
            description="Thêm thủ công hoặc nhập từ file Word/Text để bắt đầu rút đề."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <Button variant="secondary" icon={FileUp} onClick={onImport}>Nhập Word/Text</Button>
                <Button icon={Plus} onClick={onAdd}>Thêm câu hỏi</Button>
              </div>
            }
          />
        )
      ) : (
        <div className="divide-y divide-slate-100">
          {items.slice((currentPage - 1) * pageSize, currentPage * pageSize).map((item, index) => {
            const isPending = item.id.startsWith('temp-');
            const isDeleting = deletingId === item.id;
            const isToggling = togglingId === item.id;
            return (
            <article key={item.id}
              className={cx(
                'flex flex-wrap items-start gap-x-3 gap-y-2 p-4 transition-colors hover:bg-slate-50/70 sm:flex-nowrap',
                (isPending || isDeleting) && 'bg-slate-50/60'
              )}>
              <span className="hidden w-7 shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-slate-500 sm:block">
                {(currentPage - 1) * pageSize + index + 1}
              </span>
              <div className="min-w-0 flex-1 basis-60">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <Badge variant={SECTION_TONE[item.body.section]}>
                    Phần {item.body.section} · {SECTION_TITLES[item.body.section]}
                  </Badge>
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
                    <span className={cx('h-1.5 w-1.5 rounded-full', LEVEL_DOT[item.level])} />
                    {LEVELS[item.level]}
                  </span>
                  {item.topic && (
                    <>
                      <span className="text-slate-300">·</span>
                      <span className="truncate text-xs text-slate-500" title={item.topic}>{item.topic}</span>
                    </>
                  )}
                </div>
                <div className="mt-1.5 break-words text-sm text-slate-800"><MathText value={item.body.content} /></div>
              </div>
              <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:shrink-0 sm:justify-end">
                {isPending || isDeleting ? (
                  <span className="inline-flex items-center gap-2 px-1.5 py-1 text-xs font-medium text-slate-500">
                    {isPending && syncError
                      ? <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                      : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {isPending ? (syncError ? 'Chưa đồng bộ' : 'Đang lưu...') : 'Đang xóa...'}
                  </span>
                ) : (
                  <>
                    <div className="flex items-center gap-1">
                      <ActiveSwitch active={item.active} disabled={busy || isToggling}
                        onChange={() => onToggle(item)} />
                      {isToggling && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <Button variant="ghost" size="sm" icon={Pencil} disabled={busy || isToggling}
                        aria-label="Sửa câu hỏi" onClick={() => onEditItem(item)}>Sửa</Button>
                      <Button variant="ghost-danger" size="sm" icon={Trash2} disabled={busy || isToggling}
                        aria-label="Xóa câu hỏi" onClick={() => onRemoveItem(item)}>Xóa</Button>
                    </div>
                  </>
                )}
              </div>
            </article>
            );
          })}
        </div>
      )}
      <Pagination
        page={currentPage}
        total={items.length}
        totalPages={totalPages}
        limit={pageSize}
        limitOptions={PAGE_SIZE_OPTIONS}
        onChange={onPage}
        onLimitChange={onPageSize}
      />
    </div>
  );
}
