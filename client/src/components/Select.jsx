import { forwardRef } from 'react';
import { ChevronDown } from 'lucide-react';
import { cx } from '../utils/format';
import { inputBaseClass, hasWidthClass } from './Input';

const Select = forwardRef(function Select({ className = '', invalid, children, ...props }, ref) {
  return (
    <div className={cx('group relative', hasWidthClass(className) ? className : 'w-full')}>
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cx(
          inputBaseClass,
          'w-full cursor-pointer appearance-none pr-10',
          invalid && 'border-rose-400'
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400 transition-colors group-focus-within:text-slate-600"
      />
    </div>
  );
});

export default Select;
