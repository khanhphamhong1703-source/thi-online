import { BarChart3 } from 'lucide-react';
import Modal from '../Modal';

function SummaryLine({ stats }) {
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-500">
      <span>
        <strong className="font-semibold text-slate-900">{stats.total}</strong> bài đã nộp
      </span>
      <span>
        Trung bình{' '}
        <strong className="font-semibold text-slate-900">
          {stats.averageScore}
          {stats.maxScore ? `/${stats.maxScore}` : ''}
        </strong>
      </span>
      <span>
        Cao nhất <strong className="font-semibold text-emerald-700">{stats.highestScore}</strong>
      </span>
      <span>
        Thấp nhất <strong className="font-semibold text-rose-700">{stats.lowestScore}</strong>
      </span>
    </div>
  );
}

function ScoreColumns({ items, maxScore }) {
  const maxCount = Math.max(1, ...items.map((item) => item.count));

  return (
    <div>
      <div className="mx-auto flex h-56 w-full max-w-[640px] items-end gap-1 sm:h-64 sm:gap-2">
        {items.map((item) => {
          const height = (item.count / maxCount) * 100;
          return (
            <div
              key={item.label}
              className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1.5"
              title={`${item.label} điểm: ${item.count} bài`}
            >
              <span className="text-[10px] font-semibold text-slate-700 sm:text-xs">
                {item.count}
              </span>
              <div className="flex w-full max-w-[30px] flex-1 items-end rounded-t-md bg-slate-100">
                <div
                  className="w-full rounded-t-md bg-brand-600 transition-all duration-300"
                  style={{
                    height: item.count ? `${Math.max(4, height)}%` : '0%',
                  }}
                />
              </div>
              <span className="whitespace-nowrap text-[9px] font-semibold text-slate-700 sm:text-[11px]">
                {item.label}
              </span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-center text-xs text-slate-400">
        Điểm (thang {maxScore})
      </p>
    </div>
  );
}

export default function ScoreChartModal({ open, onClose, stats, examTitle }) {
  const items = stats?.scoreDistribution ?? [];
  const total = stats?.total ?? 0;
  const peak = items.reduce(
    (best, item) => (item.count > best.count ? item : best),
    items[0] ?? { label: '—', count: 0 }
  );
  const peakPercent = total ? Math.round((peak.count / total) * 100) : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Thống kê điểm"
      description={
        examTitle
          ? `Số lượng bài theo từng khoảng 1 điểm của đề "${examTitle}"`
          : 'Số lượng bài theo từng khoảng 1 điểm'
      }
      size="xl"
    >
      {total === 0 || items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 px-4 py-12 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100">
            <BarChart3 className="h-6 w-6 text-slate-400" />
          </div>
          <div>
            <p className="font-semibold text-slate-800">Chưa có dữ liệu thống kê</p>
            <p className="mt-1 text-sm text-slate-500">
              Biểu đồ sẽ hiển thị khi học sinh nộp bài và bài làm được chấm điểm.
            </p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <SummaryLine stats={stats} />

          <div className="rounded-xl border border-slate-100 bg-white px-4 py-5 sm:px-6">
            <ScoreColumns items={items} maxScore={stats.maxScore} />
          </div>

          <p className="text-sm text-slate-600">
            Khoảng điểm nhiều bài nhất:{' '}
            <span className="font-semibold text-slate-900">
              {peak.label} ({peak.count} bài, {peakPercent}%)
            </span>
          </p>
        </div>
      )}
    </Modal>
  );
}
