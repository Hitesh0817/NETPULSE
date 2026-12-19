import { useMemo } from 'react';
import { TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { computeHistoryAnalytics } from '../../utils/analytics.js';
import { formatLatency, formatSpeed } from '../../utils/formatters.js';

function formatSignedDelta(value, unit) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return '—';
  }
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(1)} ${unit}`;
}

export function HistoryAnalyticsPanel({ records = [], totalCount = 0 }) {
  const { t } = useI18n();
  const analytics = useMemo(() => computeHistoryAnalytics(records), [records]);

  const displayedCount = Math.max(totalCount || 0, analytics.completedCount);

  return (
    <section aria-label={t('Historical Performance Analytics')} className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
        <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
          {t('Performance Analytics')}
        </h2>
        <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
          {analytics.hasData
            ? analytics.completedCount === 1
              ? t('Computed strictly from {count} recorded test', {
                  count: analytics.completedCount,
                })
              : t('Computed strictly from {count} recorded tests', {
                  count: analytics.completedCount,
                })
            : t('No completed tests available for analytics')}
        </span>
      </div>

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            {t('Average Download')}
          </p>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span
              dir="ltr"
              className="font-mono text-2xl font-bold tracking-tight text-[#3B82F6] tabular-nums"
            >
              {formatSpeed(analytics.averageDownloadMbps)}
            </span>
            <span dir="ltr" className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              Mbps
            </span>
          </div>
          <p className="mt-2 font-mono text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
            {t('Peak {speed} Mbps', { speed: formatSpeed(analytics.highestDownloadMbps) })}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            {t('Average Upload')}
          </p>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span
              dir="ltr"
              className="font-mono text-2xl font-bold tracking-tight text-[#06B6D4] tabular-nums"
            >
              {formatSpeed(analytics.averageUploadMbps)}
            </span>
            <span dir="ltr" className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              Mbps
            </span>
          </div>
          <p className="mt-2 font-mono text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
            {t('Peak {speed} Mbps', { speed: formatSpeed(analytics.highestUploadMbps) })}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            {t('Average Latency & Jitter')}
          </p>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span
              dir="ltr"
              className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] tabular-nums"
            >
              {formatLatency(analytics.averagePingMs)}
            </span>
            <span dir="ltr" className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              ms
            </span>
          </div>
          <p className="mt-2 font-mono text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
            {t('Avg Jitter {jitter} ms', { jitter: formatLatency(analytics.averageJitterMs) })}
          </p>
        </article>

        <article className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] p-5">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-[#94A3B8]">
            {t('Completed Tests')}
          </p>
          <div className="mt-2.5 flex items-baseline gap-1.5">
            <span
              dir="ltr"
              className="font-mono text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] tabular-nums"
            >
              {displayedCount}
            </span>
            <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              {displayedCount === 1 ? t('record') : t('records')}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-[#94A3B8]">
            {t('Cancelled and failed tests excluded')}
          </p>
        </article>
      </div>

      {/* Recent Performance Trend Strip */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] px-5 py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            {analytics.hasTrend ? (
              analytics.trend.direction === 'improving' ? (
                <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
              ) : analytics.trend.direction === 'declining' ? (
                <TrendingDown className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              ) : (
                <Minus className="mt-0.5 h-4 w-4 shrink-0 text-[#3B82F6]" aria-hidden="true" />
              )
            ) : (
              <Minus className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            )}

            <div className="text-xs sm:text-sm">
              <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                {t('Recent Performance Trend:')}{' '}
                <span className="capitalize text-[#3B82F6] dark:text-[#06B6D4]">
                  {analytics.hasTrend ? t(analytics.trend.direction) : t('Insufficient History')}
                </span>
              </p>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-[#94A3B8]">
                {analytics.hasTrend
                  ? analytics.trend.comparedAgainstCount === 1
                    ? t('Latest completed test compared against the prior {count} record.', {
                        count: analytics.trend.comparedAgainstCount,
                      })
                    : t('Latest completed test compared against the prior {count} records.', {
                        count: analytics.trend.comparedAgainstCount,
                      })
                  : t(analytics.trendNotice)}
              </p>
            </div>
          </div>

          {analytics.hasTrend && (
            <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums">
              <span>
                {t('Down:')}{' '}
                <strong dir="ltr" className="font-semibold text-[#3B82F6]">
                  {formatSignedDelta(analytics.trend.downloadDeltaMbps, 'Mbps')}
                </strong>
              </span>
              <span>
                {t('Up:')}{' '}
                <strong dir="ltr" className="font-semibold text-[#06B6D4]">
                  {formatSignedDelta(analytics.trend.uploadDeltaMbps, 'Mbps')}
                </strong>
              </span>
              <span>
                {t('Ping:')}{' '}
                <strong dir="ltr" className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                  {formatSignedDelta(analytics.trend.pingDeltaMs, 'ms')}
                </strong>
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
