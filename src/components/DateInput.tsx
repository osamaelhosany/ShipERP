import { useEffect, useRef, useState, type InputHTMLAttributes } from 'react';
import { Calendar } from 'lucide-react';
import { fmtDate, parseDmy, toIsoDate } from '../utils/dates';

type DateChange = { target: { value: string }; currentTarget: { value: string } };

export interface DateInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'onChange' | 'min' | 'max'> {
  /** ISO "YYYY-MM-DD" (a stored "YYYY-MM-DDTHH:mm" is accepted and shown as its date). */
  value?: string | null;
  /** Receives the ISO date ("" when cleared), shaped like an input event so `e.target.value` works. */
  onChange?: (e: DateChange) => void;
  min?: string;
  max?: string;
}

/**
 * Date-only field that always reads and types as dd/mm/yyyy, whatever the browser locale.
 * The calendar button opens the browser's own date picker; the stored value stays ISO.
 */
export function DateInput({ value, onChange, className = '', min, max, disabled, placeholder = 'dd/mm/yyyy', onBlur, ...rest }: DateInputProps) {
  const iso = toIsoDate(value);
  const [text, setText] = useState(fmtDate(iso));
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => setText(fmtDate(iso)), [iso]);

  const emit = (v: string) => {
    if (v === iso) return;
    onChange?.({ target: { value: v }, currentTarget: { value: v } });
  };
  const inRange = (v: string) => (!min || v >= min) && (!max || v <= max);

  const onType = (raw: string) => {
    let t = raw.replace(/[^\d/.\-]/g, '').replace(/[.\-]/g, '/').slice(0, 10);
    // Auto-insert the slash after day and month while typing forward.
    if (raw.length > text.length && (/^\d{2}$/.test(t) || /^\d{1,2}\/\d{2}$/.test(t))) t += '/';
    setText(t);
    if (!t) return emit('');
    const p = parseDmy(t);
    if (p && /\d{4}$/.test(t) && inRange(p)) emit(p);
  };

  const commit = () => {
    const p = parseDmy(text);
    if (!text.trim()) emit('');
    else if (p && inRange(p)) {
      emit(p);
      setText(fmtDate(p));
    } else setText(fmtDate(iso));
  };

  const full = /\bw-full\b/.test(className);
  return (
    <span className={`relative ${full ? 'flex w-full' : 'inline-flex align-middle'} items-center min-w-0`}>
      <input
        {...rest}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={text}
        disabled={disabled}
        onChange={(e) => onType(e.target.value)}
        onBlur={(e) => {
          commit();
          onBlur?.(e);
        }}
        className={`${className} !pr-7 min-w-[7rem]`}
      />
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        aria-label="Pick date"
        onClick={() => {
          const el = picker.current;
          if (!el) return;
          try {
            el.showPicker();
          } catch {
            el.focus();
            el.click();
          }
        }}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[var(--mut)] hover:text-[var(--ink)] disabled:opacity-40"
      >
        <Calendar className="w-3.5 h-3.5" />
      </button>
      <input
        ref={picker}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        value={iso}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => emit(e.target.value)}
        className="absolute right-0 bottom-0 w-px h-px opacity-0 pointer-events-none"
      />
    </span>
  );
}

export default DateInput;
