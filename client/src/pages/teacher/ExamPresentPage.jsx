import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Clock3,
  Copy,
  Globe2,
  GraduationCap,
  LockKeyhole,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react';
import { examApi } from '../../api/exams';
import { getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';
import { formatDateTime } from '../../utils/format';
import LoadingState from '../../components/LoadingState';
import {
  enterExamFullscreen,
  exitExamFullscreen,
  getFullscreenElement,
  isExamFullscreenSupported,
} from '../../utils/fullscreen';

function pad2(value) {
  return String(value).padStart(2, '0');
}

function formatCountdown(milliseconds) {
  const total = Math.max(0, Math.floor(milliseconds / 1000));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0
    ? `${hours}:${pad2(minutes)}:${pad2(seconds)}`
    : `${pad2(minutes)}:${pad2(seconds)}`;
}

export default function ExamPresentPage() {
  const { id } = useParams();
  const toast = useToast();
  const [exam, setExam] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(getFullscreenElement()));
  const fullscreenSupported = isExamFullscreenSupported();

  useEffect(() => {
    let active = true;

    const load = () => {
      examApi
        .get(id)
        .then(({ data }) => {
          if (!active) return;
          setExam(data.data);
          setError('');
        })
        .catch((apiError) => {
          if (active) setError(getErrorMessage(apiError, 'Không tải được ca thi'));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    load();
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(getFullscreenElement()));
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const toggleFullscreen = async () => {
    if (isFullscreen) {
      await exitExamFullscreen();
    } else {
      await enterExamFullscreen();
    }
    setIsFullscreen(Boolean(getFullscreenElement()));
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(exam.accessCode);
      toast.success('Đã sao chép mã ca thi');
    } catch {
      toast.info(`Mã ca thi: ${exam.accessCode}`);
    }
  };

  const handleCloseWindow = () => {
    window.close();
    window.setTimeout(() => {
      if (!window.closed) {
        toast.info('Trình duyệt không cho đóng cửa sổ tự động. Hãy đóng tab/cửa sổ này.');
      }
    }, 300);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950">
        <LoadingState fullPage label="Đang tải ca thi..." />
      </div>
    );
  }

  if (!exam) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 px-6 text-center text-slate-200">
        <p className="text-lg font-semibold">Không tải được ca thi</p>
        <p className="max-w-md text-sm text-slate-400">{error}</p>
      </div>
    );
  }

  const closeAt = exam.closeAt ? new Date(exam.closeAt).getTime() : null;
  const hasEnded = closeAt !== null && now >= closeAt;

  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto flex min-h-screen w-full max-w-[1600px] flex-col px-4 py-4 sm:px-10 sm:py-7">
        <header className="flex flex-wrap items-center justify-between gap-3">
          {!hasEnded && closeAt ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-400/10 px-4 py-1.5 font-mono text-xl font-bold tabular-nums text-emerald-300 sm:text-2xl">
                <Clock3 className="h-4 w-4" />
                {formatCountdown(closeAt - now)}
              </span>
              <span className="text-xs text-slate-400 sm:text-sm">
                còn lại · đóng lúc {formatDateTime(exam.closeAt)}
              </span>
            </div>
          ) : (
            <span />
          )}
          <div className="flex flex-wrap items-center gap-2">
            {hasEnded ? null : (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                <Copy className="h-3.5 w-3.5" />
                Sao chép mã
              </button>
            )}
            {fullscreenSupported ? (
              <button
                type="button"
                onClick={toggleFullscreen}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
                {isFullscreen ? 'Thoát toàn màn hình' : 'Toàn màn hình'}
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleCloseWindow}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
              Đóng cửa sổ
            </button>
          </div>
        </header>

        <main className="flex flex-1 flex-col justify-center py-6 sm:py-8">
          {hasEnded ? (
            <div className="mx-auto w-full max-w-3xl rounded-3xl border border-rose-400/30 bg-rose-400/10 px-6 py-8 text-center sm:px-10 sm:py-10">
              <LockKeyhole className="mx-auto h-8 w-8 text-rose-300 sm:h-10 sm:w-10" />
              <h1 className="mt-4 text-2xl font-bold sm:text-4xl">Ca thi đã kết thúc</h1>
              <p className="mt-2 text-sm text-slate-300 sm:text-base">
                Đã khoá lúc {formatDateTime(exam.closeAt)}
              </p>
              <p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-slate-300 sm:text-base sm:leading-7">
                Học sinh không thể bắt đầu lượt làm mới. Các bài đang làm đã được hệ thống tự nộp
                khi hết thời gian.
              </p>
            </div>
          ) : (
            <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-14">
              <section className="min-w-0 text-center lg:text-left">
                <p className="text-xs font-semibold uppercase tracking-[0.45em] text-slate-400 sm:text-sm">
                  Mã ca thi
                </p>

                <div className="mt-4 grid grid-cols-6 gap-2 sm:mt-6 sm:gap-3 lg:gap-4">
                  {String(exam.accessCode || '')
                    .split('')
                    .map((character, index) => (
                      <span
                        key={`${character}-${index}`}
                        className="flex aspect-[4/5] w-full items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[clamp(1.75rem,6vw,5rem)] font-black leading-none text-white shadow-[0_10px_40px_-20px_rgba(255,255,255,0.4)] sm:rounded-2xl"
                      >
                        {character}
                      </span>
                    ))}
                </div>

                <h1 className="mt-6 text-2xl font-bold leading-tight sm:mt-8 sm:text-4xl">
                  {exam.title}
                </h1>
                <p className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-sm text-slate-400 sm:text-base lg:justify-start">
                  <span className="inline-flex items-center gap-1.5">
                    <GraduationCap className="h-4 w-4" />
                    {exam.subject}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 className="h-4 w-4" />
                    Thời gian làm bài: {exam.durationMinutes} phút
                  </span>
                </p>
              </section>

              <section className="rounded-3xl border border-white/10 bg-white/5 p-6 sm:p-8">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white">
                    <Globe2 className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-[0.3em] text-slate-400">
                      Học sinh truy cập
                    </p>
                    <p className="mt-1 break-all text-3xl font-black leading-none tracking-tight text-white sm:text-[clamp(2rem,3.2vw,3rem)]">
                      viexam.io.vn
                    </p>
                  </div>
                </div>

                <p className="mt-3 text-sm leading-6 text-slate-300">
                  Mở trình duyệt trên điện thoại hoặc máy tính và nhập địa chỉ trên.
                </p>

                <div className="my-5 h-px bg-white/10" />

                <ol className="space-y-3">
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-slate-900">
                      1
                    </span>
                    <p className="text-sm leading-6 text-slate-300 sm:text-base sm:leading-7">
                      Nhập <strong className="font-bold text-white">mã ca thi</strong> hiển thị
                      trên màn hình.
                    </p>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-slate-900">
                      2
                    </span>
                    <p className="text-sm leading-6 text-slate-300 sm:text-base sm:leading-7">
                      Nhập <strong className="font-bold text-white">mã học sinh</strong> của em.
                    </p>
                  </li>
                  <li className="flex items-start gap-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-xs font-bold text-slate-900">
                      3
                    </span>
                    <p className="text-sm leading-6 text-slate-300 sm:text-base sm:leading-7">
                      Kiểm tra thông tin và bấm{' '}
                      <strong className="font-bold text-white">Bắt đầu thi</strong> để vào phòng
                      thi.
                    </p>
                  </li>
                </ol>
              </section>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
