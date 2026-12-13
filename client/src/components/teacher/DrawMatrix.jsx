import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Shuffle, Trash2 } from 'lucide-react';
import { LEVELS, SECTIONS } from '../../utils/examQuestions';
import { SECTION_TITLES } from '../../utils/exam';
import { examApi } from '../../api/exams';
import { getErrorMessage } from '../../api/client';
import { useToast } from '../../contexts/ToastContext';
import { cx } from '../../utils/format';
import Button from '../Button';
import Input from '../Input';
import Select from '../Select';
import ExamPreviewModal from './ExamPreviewModal';

const CHIP =
  'focus-ring rounded-full border px-2.5 py-1 text-xs font-medium transition';
const CHIP_ACTIVE = 'border-brand-500 bg-brand-50 text-brand-700';
const CHIP_IDLE = 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50';

let groupSeed = 0;

export function makeGroup(label = '') {
  groupSeed += 1;
  return {
    id: `group-${Date.now()}-${groupSeed}`,
    label,
    topics: [],
    rules: [],
  };
}

export function normalizePlan(plan) {
  if (!plan) return plan;
  if (Array.isArray(plan.groups)) return plan;
  const { rules, ...rest } = plan;
  return {
    ...rest,
    groups: [{ id: 'legacy', label: 'Tất cả nhóm', topics: [], rules: rules || [] }],
  };
}

function planWithGroups(plan, groups) {
  const { rules, ...rest } = plan;
  return { ...rest, groups };
}

function allRules(plan) {
  const groups = normalizePlan(plan)?.groups || [];
  return groups.flatMap(group => group.rules || []);
}

function groupName(group, index) {
  if (group.label?.trim()) return group.label.trim();
  if (group.topics?.length) return group.topics.join(', ');
  return `Nhóm ${index + 1}`;
}

export function groupAvailability(bank, group, section, level) {
  if (!bank) return 0;
  if (!group.topics?.length) return bank.available?.[section + level] || 0;
  const map = bank.topicAvailable || {};
  return group.topics.reduce(
    (sum, topic) => sum + (map[`${section}|${level}|${topic}`] || 0),
    0
  );
}

export function matrixSummary(plan, scores) {
  return SECTIONS.map(section => {
    const count = allRules(plan)
      .filter(rule => rule.section === section)
      .reduce((sum, rule) => sum + rule.count, 0);
    const unit =
      section === 'II' ? Number(scores[3]) || 0 : Number(plan.points?.[section]) || 0;
    return {
      section,
      title: SECTION_TITLES[section],
      count,
      points: Math.round(count * unit * 100) / 100,
    };
  });
}

export function matrixError(plan, bank) {
  if (!plan?.bankId || !bank) return 'Chọn ngân hàng câu hỏi.';
  const normalized = normalizePlan(plan);
  const groups = normalized.groups || [];
  const total = allRules(normalized).reduce((sum, rule) => sum + rule.count, 0);
  if (!total || total > 200) return 'Mỗi lượt cần từ 1 đến 200 câu.';
  if (
    Object.values(plan.points || {}).some(
      value => value <= 0 || value > 100
    )
  ) {
    return 'Điểm mỗi câu phải lớn hơn 0 và tối đa 100.';
  }
  if (groups.length > 1) {
    if (groups.some(group => !group.topics?.length)) {
      return 'Khi có nhiều nhóm, mỗi nhóm phải chọn ít nhất một nhóm câu hỏi.';
    }
    const topics = groups.flatMap(group => group.topics);
    if (new Set(topics).size !== topics.length) {
      return 'Các nhóm không được dùng trùng nhóm câu hỏi.';
    }
  }
  const bankTopics = bank.topics || [];
  for (const [groupIndex, group] of groups.entries()) {
    if (group.topics?.length) {
      const missing = group.topics.find(topic => !bankTopics.includes(topic));
      if (missing) return `Nhóm câu hỏi "${missing}" không còn trong ngân hàng.`;
    }
    for (const rule of group.rules || []) {
      if (!Number.isInteger(rule.count) || rule.count < 1) {
        return 'Số câu mỗi nhóm phải là số nguyên dương.';
      }
      const available = groupAvailability(bank, group, rule.section, rule.level);
      if (rule.count > available) {
        return `${groupName(group, groupIndex)} · Phần ${rule.section} · ${LEVELS[rule.level]} có ${available} câu. Hãy điều chỉnh số câu cần rút.`;
      }
    }
  }
  return '';
}

export default function DrawMatrix({
  banks,
  plan: planProp,
  onChange,
  scores,
  onScore,
  frozen,
  examId,
  title,
  duration,
}) {
  const [sample, setSample] = useState(null);
  const [drawing, setDrawing] = useState(false);
  const toast = useToast();
  const plan = normalizePlan(planProp);
  const groups = plan.groups || [];
  const selected = banks.find(bank => bank.id === plan.bankId);
  const selectedTopics = selected?.topics || [];
  const usesTopics = groups.some(group => group.topics?.length);
  const summary = matrixSummary(plan, scores);
  const error = frozen ? '' : matrixError(plan, selected);
  const total = summary.reduce((sum, row) => sum + row.count, 0);
  const canAddGroup = selectedTopics.length > 0 && groups.length < 6;

  const commitGroups = nextGroups => onChange(planWithGroups(plan, nextGroups));
  const updateGroup = (index, patch) =>
    commitGroups(
      groups.map((group, groupIndex) =>
        groupIndex === index ? { ...group, ...patch } : group
      )
    );
  const addGroup = () => commitGroups([...groups, makeGroup()]);
  const removeGroup = index =>
    commitGroups(groups.filter((_, groupIndex) => groupIndex !== index));
  const updateRule = (groupIndex, section, level, count) => {
    commitGroups(
      groups.map((group, index) => {
        if (index !== groupIndex) return group;
        const rules = (group.rules || []).filter(
          rule => rule.section !== section || rule.level !== level
        );
        if (count > 0) rules.push({ section, level, count });
        return { ...group, rules };
      })
    );
  };
  const toggleTopic = (groupIndex, topic) => {
    commitGroups(
      groups.map((group, index) => {
        if (index !== groupIndex) return group;
        const topics = group.topics.includes(topic)
          ? group.topics.filter(item => item !== topic)
          : [...group.topics, topic];
        return { ...group, topics };
      })
    );
  };
  const setAllTopics = groupIndex => updateGroup(groupIndex, { topics: [] });
  const changeBank = bankId =>
    onChange(planWithGroups({ ...plan, bankId }, [makeGroup()]));

  const preview = async () => {
    setDrawing(true);
    try {
      const response = await examApi.draw(plan, frozen ? examId : undefined);
      setSample(
        response.data.data.map(q =>
          q.section === 'II' ? { ...q, points: scores[3] } : q
        )
      );
    } catch (reason) {
      toast.error(getErrorMessage(reason));
    } finally {
      setDrawing(false);
    }
  };

  return (
    <div className="surface overflow-hidden text-sm">
      <div className="flex flex-wrap items-end justify-between gap-3 p-5">
        <label className="w-full max-w-md font-medium">
          Ngân hàng câu hỏi
          <Select
            disabled={frozen}
            value={plan.bankId}
            onChange={event => changeBank(event.target.value)}
          >
            <option value="">Chọn ngân hàng</option>
            {banks.map(bank => (
              <option key={bank.id} value={bank.id}>
                {bank.name} · {bank.subject}
              </option>
            ))}
          </Select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={Plus}
            disabled={frozen || !canAddGroup}
            title={
              selectedTopics.length
                ? undefined
                : 'Gán Nhóm cho câu hỏi để chia nhóm khi rút'
            }
            onClick={addGroup}
          >
            Thêm nhóm bài
          </Button>
          <Button
            variant="secondary"
            icon={Shuffle}
            disabled={Boolean(error)}
            loading={drawing}
            onClick={preview}
          >
            Sinh đề thử
          </Button>
        </div>
      </div>

      {!banks.length && (
        <Link
          className="block px-5 pb-5 font-semibold text-brand-600"
          to="/teacher/banks"
        >
          Tạo ngân hàng đầu tiên
        </Link>
      )}

      {selected && (
        <>
          <p className="px-5 pb-4 text-slate-600">
            {frozen
              ? 'Ma trận và nguồn câu hỏi đã chốt từ lượt thi đầu tiên.'
              : 'Mỗi nhóm có số câu riêng theo phần và mức độ. Khi có nhiều nhóm, chọn các nhóm câu hỏi không trùng nhau.'}
          </p>

          {!selectedTopics.length ? (
            <p className="mx-5 mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
              Ngân hàng chưa có nhóm câu hỏi. Gán “Nhóm” cho câu hỏi hoặc nhập
              lại kèm dòng <code>Nhóm: Bài 9–14</code> để chia nhóm khi rút.
            </p>
          ) : null}
          {selected.untagged > 0 && usesTopics ? (
            <p className="mx-5 mb-4 text-xs text-amber-700">
              {selected.untagged} câu chưa gắn nhóm sẽ không được rút khi dùng
              nhóm câu hỏi.
            </p>
          ) : null}

          <div className="border-t border-slate-100">
            {groups.map((group, groupIndex) => {
              const groupRules = group.rules || [];
              const groupCount = groupRules.reduce(
                (sum, rule) => sum + rule.count,
                0
              );
              return (
                <section
                  key={group.id || groupIndex}
                  className="border-b border-slate-100 p-5 last:border-b-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Nhóm {groupIndex + 1}
                        </span>
                        <span className="text-xs text-slate-400">
                          {groupCount} câu
                        </span>
                      </div>
                      <Input
                        value={group.label || ''}
                        disabled={frozen}
                        maxLength={160}
                        placeholder="Tên nhóm, ví dụ: Bài 9–14"
                        aria-label={`Tên nhóm ${groupIndex + 1}`}
                        className="mt-2 sm:max-w-sm"
                        onChange={event =>
                          updateGroup(groupIndex, { label: event.target.value })
                        }
                      />

                      {selectedTopics.length ? (
                        <>
                          <div className="mt-3 flex max-h-28 flex-wrap gap-1.5 overflow-y-auto pr-1">
                            {groups.length === 1 ? (
                              <button
                                type="button"
                                disabled={frozen}
                                onClick={() => setAllTopics(groupIndex)}
                                className={cx(
                                  CHIP,
                                  group.topics.length ? CHIP_IDLE : CHIP_ACTIVE
                                )}
                              >
                                Tất cả nhóm
                              </button>
                            ) : null}
                            {selectedTopics.map(topic => {
                              const active = group.topics.includes(topic);
                              return (
                                <button
                                  key={topic}
                                  type="button"
                                  disabled={frozen}
                                  onClick={() =>
                                    toggleTopic(groupIndex, topic)
                                  }
                                  className={cx(
                                    CHIP,
                                    active ? CHIP_ACTIVE : CHIP_IDLE
                                  )}
                                >
                                  {topic}
                                </button>
                              );
                            })}
                          </div>
                          {groups.length > 1 && !group.topics.length ? (
                            <p className="mt-1 text-xs text-rose-600">
                              Chọn ít nhất một nhóm câu hỏi cho nhóm này.
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <p className="mt-2 text-xs text-slate-500">
                          Câu hỏi sẽ được rút từ tất cả nhóm.
                        </p>
                      )}
                    </div>
                    <Button
                      variant="ghost-danger"
                      size="sm"
                      icon={Trash2}
                      disabled={frozen || groups.length === 1}
                      aria-label={`Xóa nhóm ${groupIndex + 1}`}
                      title="Xóa nhóm"
                      onClick={() => removeGroup(groupIndex)}
                    />
                  </div>

                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[540px] text-center">
                      <thead className="bg-slate-50 text-xs text-slate-600">
                        <tr>
                          <th className="px-4 py-3 text-left">Mức độ</th>
                          {SECTIONS.map(section => (
                            <th key={section} className="px-2 py-3">
                              Phần {section}
                              <div className="font-normal">
                                {SECTION_TITLES[section]}
                              </div>
                            </th>
                          ))}
                          <th className="px-4 py-3 text-right">Tổng</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {Object.entries(LEVELS).map(([level, name]) => {
                          const rules = groupRules.filter(
                            rule => rule.level === level
                          );
                          return (
                            <tr key={level}>
                              <th className="px-4 py-3 text-left font-medium">
                                {name}
                              </th>
                              {SECTIONS.map(section => {
                                const count =
                                  rules.find(
                                    rule => rule.section === section
                                  )?.count || 0;
                                const available = groupAvailability(
                                  selected,
                                  group,
                                  section,
                                  level
                                );
                                return (
                                  <td key={section} className="px-2 py-2">
                                    {frozen ? (
                                      <span className="font-semibold">
                                        {count}
                                      </span>
                                    ) : (
                                      <div className="inline-flex items-center gap-1">
                                        <input
                                          type="number"
                                          min="0"
                                          max={available}
                                          placeholder="0"
                                          value={count || ''}
                                          aria-label={`${name} phần ${section} nhóm ${groupIndex + 1}`}
                                          aria-invalid={count > available}
                                          className="w-16 rounded-lg border border-slate-300 px-2 py-2 text-center aria-invalid:border-rose-500"
                                          onChange={event =>
                                            updateRule(
                                              groupIndex,
                                              section,
                                              level,
                                              Number(event.target.value)
                                            )
                                          }
                                        />
                                        <span className="w-10 text-left text-xs text-slate-500">
                                          / {available}
                                        </span>
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="px-4 py-3 text-right font-semibold">
                                {rules.reduce(
                                  (sum, rule) => sum + rule.count,
                                  0
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })}
          </div>

          <div className="border-b border-slate-100 p-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Điểm mỗi câu
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-4">
              {SECTIONS.map(section => (
                <label key={section} className="text-sm">
                  <span className="mb-1 block text-xs text-slate-500">
                    Phần {section}
                  </span>
                  {section === 'II' ? (
                    <span className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 font-semibold text-slate-700">
                      {scores[3]} điểm
                    </span>
                  ) : (
                    <input
                      aria-label={`Điểm mỗi câu phần ${section}`}
                      type="number"
                      min="0.01"
                      step="0.01"
                      max="100"
                      disabled={frozen}
                      value={plan.points?.[section] || ''}
                      className="h-10 w-24 rounded-lg border border-slate-300 px-2 text-center"
                      onChange={event =>
                        onChange({
                          ...plan,
                          points: {
                            ...plan.points,
                            [section]: Number(event.target.value),
                          },
                        })
                      }
                    />
                  )}
                </label>
              ))}
            </div>
            <p className="mt-2 text-xs text-slate-500">
              Phần II dùng thang điểm Đúng/Sai bên dưới.
            </p>
          </div>

          <div className="border-b border-slate-100 bg-slate-50 px-5 py-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-slate-600">
              {summary.map(row => (
                <span key={row.section}>
                  Phần {row.section}:{' '}
                  <b className="text-slate-900">{row.count}</b> câu ·{' '}
                  <b className="text-slate-900">{row.points}</b> đ
                </span>
              ))}
              <span className="ml-auto font-semibold text-slate-900">
                Tổng {total} câu
              </span>
            </div>
          </div>

          {summary[1].count > 0 && (
            <div className="border-b border-slate-100 p-5">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Điểm Đúng/Sai
              </p>
              <div className="mt-2 flex flex-wrap gap-3">
                {scores.map((score, index) => (
                  <label key={index} className="flex items-center gap-2 text-sm">
                    <span className="text-xs text-slate-500">
                      {index + 1} ý
                    </span>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={score}
                      className="h-9 w-20 rounded-lg border border-slate-300 px-2 text-center"
                      onChange={event => onScore(index, event.target.value)}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}

          {error && (
            <p className="border-t border-amber-100 bg-amber-50 px-5 py-3 text-amber-800">
              {error}
            </p>
          )}
          {frozen && (
            <Link
              className="block p-5 font-semibold text-brand-600"
              to={'/teacher/exams/' + examId + '/keys'}
            >
              Quản lý đáp án và chấm lại
            </Link>
          )}
        </>
      )}

      <ExamPreviewModal
        open={Boolean(sample)}
        onClose={() => setSample(null)}
        exam={{
          title: title || 'Đề thử',
          durationMinutes: duration,
          questions: sample || [],
        }}
      />
    </div>
  );
}
