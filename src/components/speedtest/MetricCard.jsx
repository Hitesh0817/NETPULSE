import { memo } from 'react';

export const MetricCard = memo(function MetricCard({
  label,
  value,
  unit,
  detail,
  secondary = null,
  accent = 'blue',
  isActive = false,
  className = '',
}) {
  const accentClass =
    accent === 'cyan'
      ? 'text-[#0891B2] dark:text-[#06B6D4]'
      : accent === 'neutral'
        ? 'text-slate-700 dark:text-[#F8FAFC]'
        : 'text-[#2563EB] dark:text-[#3B82F6]';

  const borderClass = isActive
    ? accent === 'cyan'
      ? 'border-[#06B6D4]/70'
      : 'border-[#3B82F6]/70'
    : 'border-slate-200 dark:border-slate-800/80';

  return (
    <div
      className={`min-w-0 rounded-xl border ${borderClass} bg-white dark:bg-[#101622] p-5 transition-colors ${className}`}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-medium text-slate-600 dark:text-[#94A3B8]">{label}</h3>
        {unit && (
          <span dir="ltr" className="font-mono text-xs text-slate-400 dark:text-slate-500">
            {unit}
          </span>
        )}
      </div>

      <div className="mt-3 flex items-baseline gap-1.5">
        <span
          dir="ltr"
          className={`font-mono text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums ${accentClass}`}
        >
          {value}
        </span>
      </div>

      {secondary ? (
        <p className="mt-1.5 font-mono text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
          {secondary}
        </p>
      ) : (
        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">{detail}</p>
      )}
    </div>
  );
});
