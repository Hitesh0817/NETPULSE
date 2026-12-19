import { Suspense, lazy, memo, useMemo, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { buildHistoricalChartSeries } from '../../utils/analytics.js';

const LazyLineChart = lazy(() => import('../common/LazyLineChart.jsx'));

const CHART_TABS = [
  {
    id: 'download',
    label: 'Download History',
    unit: 'Mbps',
    color: '#3B82F6',
    emptyTitle: 'No historical download history data yet',
  },
  {
    id: 'upload',
    label: 'Upload History',
    unit: 'Mbps',
    color: '#06B6D4',
    emptyTitle: 'No historical upload history data yet',
  },
  {
    id: 'ping',
    label: 'Ping History',
    unit: 'ms',
    color: '#60A5FA',
    emptyTitle: 'No historical ping history data yet',
  },
];

export const HistoryChartsPanel = memo(function HistoryChartsPanel({
  records = [],
  isDark = true,
}) {
  const { t, language } = useI18n();
  const [activeTab, setActiveTab] = useState('download');

  const series = useMemo(
    () => buildHistoricalChartSeries(records, language),
    [language, records]
  );
  const activeConfig = CHART_TABS.find((tab) => tab.id === activeTab) || CHART_TABS[0];
  const values = useMemo(() => series[activeTab] || [], [activeTab, series]);
  const hasPoints = values.some((val) => typeof val === 'number' && Number.isFinite(val));
  const translatedActiveLabel = t(activeConfig.label);
  const noTimestampsLabel = t('No timestamps yet');

  const chartData = useMemo(
    () => ({
      labels: hasPoints ? series.labels : [noTimestampsLabel],
      datasets: [
        {
          label: `${translatedActiveLabel} (${activeConfig.unit})`,
          data: hasPoints ? values : [],
          borderColor: activeConfig.color,
          backgroundColor: `${activeConfig.color}22`,
          borderWidth: 2,
          tension: 0.25,
          fill: true,
          spanGaps: false,
          pointRadius: hasPoints ? 3.5 : 0,
          pointHoverRadius: 5,
        },
      ],
    }),
    [
      activeConfig.color,
      activeConfig.unit,
      hasPoints,
      noTimestampsLabel,
      series.labels,
      translatedActiveLabel,
      values,
    ]
  );

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 180 },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: hasPoints,
          mode: 'index',
          intersect: false,
        },
      },
      scales: {
        x: {
          grid: {
            color: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.06)',
          },
          ticks: {
            color: isDark ? '#94A3B8' : '#64748B',
            maxTicksLimit: 8,
            font: { family: 'JetBrains Mono, monospace', size: 11 },
          },
        },
        y: {
          beginAtZero: true,
          suggestedMax: hasPoints ? undefined : activeTab === 'ping' ? 100 : 200,
          grid: {
            color: isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(15, 23, 42, 0.06)',
          },
          ticks: {
            color: isDark ? '#94A3B8' : '#64748B',
            font: { family: 'JetBrains Mono, monospace', size: 11 },
          },
        },
      },
    }),
    [activeTab, hasPoints, isDark]
  );

  return (
    <section
      aria-label={t('Historical Performance Charts')}
      className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {t('Historical Trends Over Time')}
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
            {t('Chronological measurements plotted directly from actual test timestamps.')}
          </p>
        </div>

        <div
          role="tablist"
          aria-label={t('Historical chart metric selector')}
          className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#080B12] p-1 self-start"
        >
          {CHART_TABS.map((tab) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveTab(tab.id)}
                className={`min-h-[40px] sm:min-h-[32px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                  selected
                    ? 'bg-white dark:bg-[#101622] text-slate-900 dark:text-[#F8FAFC] shadow-sm'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                }`}
              >
                {t(tab.label)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative mt-6 h-60 w-full">
        <Suspense fallback={<div className="h-full w-full" aria-hidden="true" />}>
          <LazyLineChart data={chartData} options={chartOptions} />
        </Suspense>
        {!hasPoints && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {t(activeConfig.emptyTitle)}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-[#94A3B8]">
              {t('Complete speed tests to chart real throughput and HTTP latency across timestamps.')}
            </p>
          </div>
        )}
      </div>
    </section>
  );
});
