import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  ChevronsUpDown,
  Download,
  Eye,
  RefreshCcw,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import { examApi } from '../../api/exams';
import { downloadBlob, getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';
import { useDebounce } from '../../hooks/useDebounce';
import { cx } from '../../utils/format';
import { getAttemptDisplayStatus } from '../../utils/exam';
import PageHeader from '../../components/PageHeader';
import SearchInput from '../../components/SearchInput';
import Select from '../../components/Select';
import Button from '../../components/Button';
import Badge from '../../components/Badge';
import Pagination from '../../components/Pagination';
import EmptyState from '../../components/EmptyState';
import LoadingState from '../../components/LoadingState';
import ExamAttemptDetailModal from '../../components/ExamAttemptDetailModal';
import ConfirmDialog from '../../components/ConfirmDialog';

const SORT_COLUMNS = [
  { key: 'student', label: 'Học sinh' },
  { key: 'attemptNumber', label: 'Lượt' },
  { key: 'exitCount', label: 'Thoát' },
  { key: 'status', label: 'Trạng thái' },
  { key: 'score', label: 'Điểm' },
];

function SortHeader({ column, sort, onSort }) {
  const active = sort.key === column.key;
  const Icon = active ? (sort.dir === 'asc' ? ArrowUp : ArrowDown) : ChevronsUpDown;

  return (
    <th
      className="px-4 py-3.5 font-semibold"
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(column.key)}
        className={cx(
          'focus-ring inline-flex items-center gap-1.5 transition hover:text-slate-900',
          active ? 'text-slate-900' : 'text-slate-600'
        )}
      >
        {column.label}
        <Icon
          className={
            active ? 'h-3.5 w-3.5 text-brand-600' : 'h-3.5 w-3.5 text-slate-400'
          }
        />
      </button>
    </th>
  );
}

export default function ExamResultsPage() {
  const { id } = useParams();
  const toast = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearch = useDebounce(searchTerm, 400);
  const [classId, setClassId] = useState('all');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [sort, setSort] = useState({ key: 'startedAt', dir: 'desc' });
  const [data, setData] = useState({ items: [], pagination: null, exam: null, stats: null });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [regrading, setRegrading] = useState(false);
  const [confirmRegrade, setConfirmRegrade] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [detailAttemptId, setDetailAttemptId] = useState(null);
  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState('');
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    examApi
      .results(id, {
        page,
        limit,
        sort: sort.key,
        dir: sort.dir,
        search: debouncedSearch,
        status,
        classId: classId === 'all' ? undefined : classId,
      })
      .then(({ data: payload }) => {
        if (!active) return;
        setData({
          items: payload.data,
          pagination: payload.pagination,
          exam: payload.exam,
          stats: payload.stats || null,
        });
      })
      .catch((apiError) => {
        if (!active) return;
        const message = getErrorMessage(apiError, 'Không tải được kết quả thi');
        setError(message);
        toast.error(message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, page, limit, sort, debouncedSearch, status, classId, reloadKey, toast]);

  const handleLimitChange = (nextLimit) => {
    setLimit(nextLimit);
    setPage(1);
  };

  const handleStatusChange = (nextStatus) => {
    setStatus(nextStatus);
    setSort(
      nextStatus === 'NOT_STARTED'
        ? { key: 'student', dir: 'asc' }
        : { key: 'startedAt', dir: 'desc' }
    );
    setPage(1);
  };

  const handleSort = (key) => {
    setSort((current) =>
      current.key === key
        ? { key, dir: current.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'student' ? 'asc' : 'desc' }
    );
    setPage(1);
  };

  const pagination = data.pagination;
  const showInitialLoading = loading && data.items.length === 0;
  const isNotStarted = status === 'NOT_STARTED';
  const classOptions = data.exam?.classes?.length
    ? data.exam.classes
    : data.exam?.class
      ? [data.exam.class]
      : [];
  const selectedClass =
    classId === 'all' ? null : classOptions.find((classroom) => classroom.id === classId) || null;
  const hasFilters = Boolean(debouncedSearch) || status !== 'all' || classId !== 'all';
  const hasViewFilters = Boolean(debouncedSearch) || classId !== 'all';
  const stats = data.stats;
  const distributionMax = stats
    ? Math.max(1, ...stats.distribution.map((item) => item.count))
    : 1;

  const handleExport = async () => {
    setExporting(true);
    try {
      const response = await examApi.exportResults(
        id,
        classId === 'all' ? undefined : classId
      );
      const safeTitle = String(data.exam?.title || 'de-thi')
        .replace(/Đ/g, 'D')
        .replace(/đ/g, 'd')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 80);
      const safeClass = selectedClass
        ? `-${String(selectedClass.name)
            .replace(/Đ/g, 'D')
            .replace(/đ/g, 'd')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^A-Za-z0-9._-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 40)}`
        : '';
      downloadBlob(
        response.data,
        `bang-diem-${safeTitle || 'de-thi'}${safeClass}.xlsx`
      );
      toast.success('Đã xuất bảng điểm Excel');
    } catch (apiError) {
      toast.error(getErrorMessage(apiError, 'Không thể xuất bảng điểm Excel'));
    } finally {
      setExporting(false);
    }
  };

  const handleRegrade = async () => {
    setRegrading(true);
    try {
      const response = await examApi.regrade(id);
      const regraded = response.data?.data?.regraded ?? 0;
      if (regraded > 0) {
        toast.success(`Đã chấm lại ${regraded} bài làm theo đáp án hiện tại`);
      } else {
        toast.info('Chưa có bài nào để chấm lại');
      }
      setReloadKey((value) => value + 1);
    } catch (apiError) {
      toast.error(getErrorMessage(apiError, 'Không thể chấm lại bài làm'));
    } finally {
      setRegrading(false);
    }
  };

  const openAttemptDetail = async (attemptId) => {
    setDetailAttemptId(attemptId);
    setDetailData(null);
    setDetailError('');
    setDetailLoading(true);
    try {
      const response = await examApi.attemptDetail(id, attemptId);
      setDetailData(response.data.data);
    } catch (apiError) {
      setDetailError(getErrorMessage(apiError, 'Không tải được chi tiết bài làm'));
    } finally {
      setDetailLoading(false);
    }
  };

  const closeAttemptDetail = () => {
    setDetailAttemptId(null);
    setDetailData(null);
    setDetailError('');
  };

  const handleDeleteAttempt = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await examApi.deleteAttempt(id, deleteTarget.id);
      toast.success(`Đã xóa bài làm của ${deleteTarget.student.fullName}`);
      if (detailAttemptId === deleteTarget.id) closeAttemptDetail();
      setDeleteTarget(null);
      if (data.items.length === 1 && page > 1) {
        setPage(page - 1);
      } else {
        setReloadKey((value) => value + 1);
      }
    } catch (apiError) {
      toast.error(getErrorMessage(apiError, 'Không thể xóa bài làm'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        backTo={`/teacher/exams/${id}`}
        backLabel="Quay lại chi tiết đề thi"
        title={data.exam ? `Kết quả: ${data.exam.title}` : 'Kết quả thi'}
        fill
      />

      {stats && stats.total === 0 ? (
        <section className="surface mb-4 flex shrink-0 items-center gap-2 px-4 py-3 text-sm text-slate-500 sm:px-5">
          <BarChart3 className="h-4 w-4 shrink-0 text-slate-400" />
          Chưa có bài nộp nào được chấm. Thống kê điểm sẽ hiển thị khi học sinh nộp bài.
        </section>
      ) : null}

      {stats && stats.total > 0 ? (
        <section className="surface mb-4 flex shrink-0 flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <div className="min-w-[84px]">
              <p className="text-[11px] font-medium text-slate-500">Số bài đã nộp</p>
              <p className="text-lg font-bold leading-6 text-slate-900">{stats.total}</p>
            </div>
            <div className="min-w-[84px]">
              <p className="text-[11px] font-medium text-slate-500">Điểm trung bình</p>
              <p className="text-lg font-bold leading-6 text-slate-900">
                {stats.averageScore === null ? (
                  '—'
                ) : (
                  <>
                    {stats.averageScore}
                    <span className="ml-1 text-xs font-medium text-slate-500">
                      / {stats.maxScore}
                    </span>
                  </>
                )}
              </p>
            </div>
            <div className="min-w-[84px]">
              <p className="text-[11px] font-medium text-slate-500">Tỷ lệ trung bình</p>
              <p className="text-lg font-bold leading-6 text-slate-900">
                {stats.averagePercent === null ? '—' : `${stats.averagePercent}%`}
              </p>
            </div>
            <div className="min-w-[84px]">
              <p className="text-[11px] font-medium text-slate-500">Điểm cao nhất</p>
              <p className="text-lg font-bold leading-6 text-emerald-700">
                {stats.highestScore === null ? (
                  '—'
                ) : (
                  <>
                    {stats.highestScore}
                    <span className="ml-1 text-xs font-medium text-slate-500">
                      ({Math.round(stats.highestPercent)}%)
                    </span>
                  </>
                )}
              </p>
            </div>
            <div className="min-w-[84px]">
              <p className="text-[11px] font-medium text-slate-500">Điểm thấp nhất</p>
              <p className="text-lg font-bold leading-6 text-rose-700">
                {stats.lowestScore === null ? (
                  '—'
                ) : (
                  <>
                    {stats.lowestScore}
                    <span className="ml-1 text-xs font-medium text-slate-500">
                      ({Math.round(stats.lowestPercent)}%)
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          {stats.total > 0 ? (
            <div className="hidden items-end gap-1.5 sm:flex" aria-hidden="true">
              {stats.distribution.map((item) => {
                const height = (item.count / distributionMax) * 100;
                return (
                  <div
                    key={item.label}
                    className="flex w-12 flex-col items-center gap-1"
                    title={`${item.label}: ${item.count} bài`}
                  >
                    <span className="text-[10px] font-semibold leading-3 text-slate-600">
                      {item.count}
                    </span>
                    <div className="flex h-8 w-full items-end rounded bg-slate-100">
                      <div
                        className="w-full rounded bg-brand-500 transition-all"
                        style={{ height: item.count ? `${Math.max(8, height)}%` : '0%' }}
                      />
                    </div>
                    <span className="whitespace-nowrap text-[10px] leading-3 text-slate-400">
                      {item.label}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="surface flex min-h-[440px] flex-1 flex-col overflow-hidden sm:min-h-[580px]">
        <div className="flex shrink-0 flex-col gap-3 border-b border-slate-100 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
          <SearchInput
            value={searchTerm}
            onChange={(event) => {
              setSearchTerm(event.target.value);
              setPage(1);
            }}
            placeholder="Mã hoặc tên học sinh..."
            className="w-full min-w-0 lg:max-w-[17rem]"
          />
          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <div className="flex flex-wrap items-center gap-2">
              {classOptions.length ? (
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="attempt-class"
                    className="whitespace-nowrap text-sm text-slate-500"
                  >
                    Lớp
                  </label>
                  <Select
                    id="attempt-class"
                    value={classId}
                    onChange={(event) => {
                      setClassId(event.target.value);
                      setPage(1);
                    }}
                    className="w-32"
                  >
                    <option value="all">Tất cả lớp</option>
                    {classOptions.map((classroom) => (
                      <option key={classroom.id} value={classroom.id}>
                        {classroom.name}
                      </option>
                    ))}
                  </Select>
                </div>
              ) : null}
              <div className="flex items-center gap-2">
                <label
                  htmlFor="attempt-status"
                  className="whitespace-nowrap text-sm text-slate-500"
                >
                  Trạng thái
                </label>
                <Select
                  id="attempt-status"
                  value={status}
                  onChange={(event) => handleStatusChange(event.target.value)}
                  className="w-44"
                >
                  <option value="all">Tất cả trạng thái</option>
                  <option value="SUBMITTED">Đã nộp</option>
                  <option value="AUTO_SUBMITTED">Tự nộp</option>
                  <option value="IN_PROGRESS">Đang làm</option>
                  <option value="NOT_STARTED">Chưa thi</option>
                </Select>
              </div>
            </div>
            {data.exam ? (
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  icon={RotateCcw}
                  loading={regrading}
                  onClick={() => setConfirmRegrade(true)}
                  title="Chấm lại toàn bộ bài đã nộp theo đáp án hiện tại"
                >
                  Chấm lại
                </Button>
                <Button
                  variant="secondary"
                  icon={Download}
                  loading={exporting}
                  onClick={handleExport}
                >
                  Xuất Excel
                </Button>
              </div>
            ) : null}
          </div>
        </div>

        {error && data.items.length > 0 ? (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-amber-100 bg-amber-50 px-5 py-3 text-sm text-amber-800">
            <span>{error}</span>
            <button
              type="button"
              className="inline-flex items-center gap-1 font-semibold"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              <RefreshCcw className="h-3.5 w-3.5" /> Thử lại
            </button>
          </div>
        ) : null}

        {showInitialLoading ? (
          <LoadingState label="Đang tải kết quả thi..." />
        ) : error && data.items.length === 0 ? (
          <EmptyState
            icon={BarChart3}
            title="Không tải được kết quả"
            description={error}
            action={
              <Button variant="secondary" icon={RefreshCcw} onClick={() => setReloadKey((v) => v + 1)}>
                Thử lại
              </Button>
            }
          />
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={Users}
            title={
              isNotStarted
                ? !classOptions.length
                  ? 'Đề thi chưa gán lớp'
                  : hasViewFilters
                    ? 'Không có học sinh chưa thi phù hợp'
                    : 'Tất cả học sinh đã làm bài'
                : hasFilters
                  ? 'Không có kết quả phù hợp'
                  : 'Chưa có học sinh làm bài'
            }
            description={
              isNotStarted
                ? !classOptions.length
                  ? 'Gán lớp cho đề thi để theo dõi học sinh chưa làm bài.'
                  : hasViewFilters
                    ? 'Hãy thử lớp hoặc từ khóa khác.'
                    : 'Toàn bộ học sinh thuộc lớp của đề đã bắt đầu làm bài.'
                : hasFilters
                  ? 'Hãy thử lớp, từ khóa hoặc trạng thái khác.'
                  : 'Kết quả sẽ xuất hiện khi học sinh bắt đầu làm bài.'
            }
            action={
              isNotStarted && classOptions.length && !hasViewFilters ? (
                <Button variant="secondary" onClick={() => handleStatusChange('all')}>
                  Xem tất cả bài làm
                </Button>
              ) : hasFilters ? (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchTerm('');
                    setStatus('all');
                    setClassId('all');
                    setPage(1);
                  }}
                >
                  Xóa bộ lọc
                </Button>
              ) : null
            }
          />
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-auto">
              <table className={cx('w-full text-sm', isNotStarted ? 'min-w-[420px]' : 'min-w-[760px]')}>
                <thead className="sticky top-0 z-10">
                  <tr className="table-header">
                    <th className="w-14 px-5 py-3.5 font-semibold">STT</th>
                    {isNotStarted ? (
                      <SortHeader
                        column={SORT_COLUMNS[0]}
                        sort={sort}
                        onSort={handleSort}
                      />
                    ) : (
                      <>
                        {SORT_COLUMNS.map((column) => (
                          <SortHeader
                            key={column.key}
                            column={column}
                            sort={sort}
                            onSort={handleSort}
                          />
                        ))}
                        <th className="sticky right-0 z-20 w-24 whitespace-nowrap bg-inherit px-4 py-3.5 text-right font-semibold shadow-[-6px_0_12px_-8px_rgba(15,23,42,0.15)]">
                          Thao tác
                        </th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className={loading ? 'opacity-60' : ''}>
                  {data.items.map((attempt, index) => {
                    const statusMeta = getAttemptDisplayStatus(attempt.status);
                    const rowNotStarted = attempt.status === 'NOT_STARTED';
                    return (
                      <tr
                        key={attempt.id || attempt.studentId}
                        className="table-row bg-white"
                      >
                        <td className="px-5 py-4 text-slate-500">
                          {(pagination.page - 1) * pagination.limit + index + 1}
                        </td>
                        <td className="px-4 py-4">
                          <p className="font-semibold text-slate-900">{attempt.student.fullName}</p>
                          <p className="text-xs text-slate-500">{attempt.student.studentCode}</p>
                        </td>
                        {isNotStarted ? null : (
                          <>
                            <td className="px-4 py-4 text-slate-600">
                              {rowNotStarted ? '—' : `#${attempt.attemptNumber}`}
                            </td>
                            <td className="px-4 py-4">
                              {rowNotStarted ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <Badge variant={attempt.exitCount ? 'locked' : 'neutral'}>
                                  {attempt.exitCount || 0}
                                </Badge>
                              )}
                            </td>
                            <td className="px-4 py-4">
                              <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>
                            </td>
                            <td className="px-4 py-4">
                              {attempt.score === null || attempt.score === undefined ? (
                                <span className="text-slate-400">—</span>
                              ) : (
                                <div>
                                  <p className="font-bold text-slate-900">
                                    {attempt.score}
                                    <span className="text-xs font-medium text-slate-500">
                                      /{attempt.maxScore}
                                    </span>
                                  </p>
                                  <p className="text-xs text-slate-500">{attempt.percent}%</p>
                                </div>
                              )}
                            </td>
                            <td className="sticky right-0 z-[1] bg-inherit px-4 py-4 text-right shadow-[-6px_0_12px_-8px_rgba(15,23,42,0.15)]">
                              {attempt.id ? (
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openAttemptDetail(attempt.id)}
                                    className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
                                    title="Xem chi tiết bài làm"
                                    aria-label={`Xem chi tiết bài làm của ${attempt.student.fullName}`}
                                  >
                                    <Eye className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTarget(attempt)}
                                    className="focus-ring inline-flex h-8 w-8 items-center justify-center rounded-lg text-rose-500 transition hover:bg-rose-50 hover:text-rose-700"
                                    title="Xóa bài làm"
                                    aria-label={`Xóa bài làm của ${attempt.student.fullName}`}
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={pagination.page}
              totalPages={pagination.totalPages}
              total={pagination.total}
              limit={pagination.limit}
              onChange={setPage}
              onLimitChange={handleLimitChange}
            />
          </>
        )}
      </div>

      <ConfirmDialog
        open={confirmRegrade}
        onClose={() => setConfirmRegrade(false)}
        onConfirm={async () => {
          await handleRegrade();
          setConfirmRegrade(false);
        }}
        loading={regrading}
        title="Chấm lại toàn bộ bài đã nộp?"
        description="Điểm của tất cả bài đã nộp (kể cả bài tự nộp) sẽ được tính lại theo đáp án và thang điểm hiện tại của đề. Lượt đang làm bài không bị ảnh hưởng."
        confirmLabel="Chấm lại"
        tone="primary"
      />

      <ExamAttemptDetailModal
        open={Boolean(detailAttemptId)}
        onClose={closeAttemptDetail}
        loading={detailLoading}
        detail={detailData}
        error={detailError}
        onRetry={() => openAttemptDetail(detailAttemptId)}
        onDelete={() => {
          if (!detailData) return;
          closeAttemptDetail();
          setDeleteTarget({
            id: detailData.attempt.id,
            status: detailData.attempt.status,
            attemptNumber: detailData.attempt.attemptNumber,
            student: detailData.student,
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteAttempt}
        loading={deleting}
        title="Xóa bài làm này?"
        description={
          deleteTarget
            ? deleteTarget.status === 'IN_PROGRESS'
              ? `Bài làm lượt #${deleteTarget.attemptNumber} của ${deleteTarget.student.fullName} đang diễn ra sẽ bị xóa và phiên thi hiện tại dừng ngay. Học sinh nhập lại mã ca thi và mã học sinh để bắt đầu lượt mới.`
              : `Bài làm lượt #${deleteTarget.attemptNumber} của ${deleteTarget.student.fullName} sẽ bị xóa vĩnh viễn, không thể phục hồi. Số lượt đã dùng của học sinh giảm đi 1.`
            : ''
        }
        confirmLabel="Xóa bài làm"
      />
    </div>
  );
}
