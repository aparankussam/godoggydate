import { MIN_BIRTH_YEAR, formatUsPartial, parseUsDateInput, partialFromIsoDate, toIsoDate } from '../../shared/dates';

/**
 * Calendar button beside a typed date box. The browser's own date input sits
 * invisibly on top, so the tap opens its picker; the box keeps MM/DD/YYYY and
 * still takes month-only or year-only dates, which a picker can't.
 */
export default function DatePickButton({ label, value, max, onPick }: {
  label: string;
  value: string;
  /** 'YYYY-MM-DD' */
  max: string;
  onPick: (usDate: string) => void;
}) {
  const typed = parseUsDateInput(value);
  return (
    <span className="relative flex w-12 shrink-0 items-center justify-center rounded-xl border-2 border-ink bg-cream text-xl focus-within:border-primary">
      <span aria-hidden="true">📅</span>
      <input
        type="date"
        aria-label={`Pick ${label} from a calendar`}
        min={`${MIN_BIRTH_YEAR}-01-01`}
        max={max}
        value={(typed.ok && toIsoDate(typed.value)) || ''}
        // Desktop browsers open the calendar only from their own tiny icon.
        onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the tap opens it anyway */ } }}
        onChange={(e) => {
          const picked = partialFromIsoDate(e.target.value);
          if (picked && picked.year >= MIN_BIRTH_YEAR) onPick(formatUsPartial(picked));
        }}
        className="absolute inset-0 h-full w-full cursor-pointer text-base opacity-0"
      />
    </span>
  );
}
