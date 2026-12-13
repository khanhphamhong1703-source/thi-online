import Input from '../Input';
import MathText from '../MathText';
import { OPTION_LETTERS } from '../../utils/examQuestions';
import { cx } from '../../utils/format';

export default function BankAnswerFields({ question, onChange, readOnlyPrompt = false }) {
  if (question.section === 'III') {
    return (
      <label className="block">
        <span className="text-sm font-medium text-slate-700">Đáp án ngắn</span>
        <Input required maxLength={4} className="mt-1.5" value={question.correctText || ''}
          placeholder="Ví dụ: 5 hoặc 0,25"
          onChange={event => onChange({ correctText: event.target.value })} />
        <span className="mt-1.5 block text-xs text-slate-500">Từ 1 đến 4 ký tự, dùng dấu phẩy cho phần thập phân.</span>
      </label>
    );
  }
  if (question.section === 'II') {
    return (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-slate-700">Đáp án đúng của từng ý</legend>
        {question.statements.map((item, index) => {
          const update = patch => onChange({
            statements: question.statements.map((value, i) => i === index ? { ...value, ...patch } : value),
          });
          return (
            <div key={index}
              className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 pl-3 sm:flex-nowrap">
              <span className="text-xs font-semibold text-slate-500">{'abcd'[index]})</span>
              <div className="min-w-0 flex-1 basis-40">
                {readOnlyPrompt ? <MathText value={item.content} /> : (
                  <Input required aria-label={'Ý ' + (index + 1)} value={item.content}
                    onChange={event => update({ content: event.target.value })} />
                )}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-1" role="group" aria-label={'Đáp án ý ' + (index + 1)}>
                {[true, false].map(value => (
                  <button key={String(value)} type="button" aria-pressed={item.correct === value}
                    className={cx(
                      'focus-ring h-9 rounded-lg px-3 text-sm font-semibold transition-colors',
                      item.correct === value
                        ? value
                          ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                          : 'bg-rose-600 text-white hover:bg-rose-700'
                        : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                    )}
                    onClick={() => update({ correct: value })}>{value ? 'Đúng' : 'Sai'}</button>
                ))}
              </div>
            </div>
          );
        })}
      </fieldset>
    );
  }
  return (
    <fieldset>
      <legend className="text-sm font-medium text-slate-700">Chọn đáp án đúng</legend>
      <div className="mt-2 space-y-2">
        {question.options.map((option, index) => (
          <label key={index}
            className="flex cursor-pointer items-center gap-3 rounded-lg border border-slate-200 bg-white p-2 pl-3 transition-colors has-[:checked]:border-brand-400 has-[:checked]:bg-brand-50/50">
            <span className="flex shrink-0 items-center gap-2">
              <input type="radio" name="correct" required checked={question.correctOption === index}
                className="h-4 w-4 accent-brand-600"
                onChange={() => onChange({ correctOption: index })} />
              <span className="w-4 text-sm font-semibold text-slate-700">{OPTION_LETTERS[index]}</span>
            </span>
            {readOnlyPrompt ? <MathText value={option} /> : (
              <Input required aria-label={'Phương án ' + OPTION_LETTERS[index]} value={option}
                onChange={event => onChange({
                  options: question.options.map((value, i) => i === index ? event.target.value : value),
                })} />
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
