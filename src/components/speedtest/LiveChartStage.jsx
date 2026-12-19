import { Suspense, lazy, memo, useMemo, useState } from 'react';
import { SPEED_TEST_STAGES, summarizeSeries } from '../../engine/index.js';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { formatLatency, formatSpeed } from '../../utils/formatters.js';

const LazyLineChart = lazy(() => import('../common/LazyLineChart.jsx'));

const SERIES_TABS = [
  {
    id: 'download',
    label: 'Download',
    unit: 'Mbps',
    color: '#3B82F6',
    emptyTitle: 'No download samples recorded yet',
    emptySubtitle: 'Start a speed test to stream real download telemetry onto this chart.',
  },
  {
    id: 'upload',
    label: 'Upload',
    unit: 'Mbps',
    color: '#06B6D4',
    emptyTitle: 'No upload samples recorded yet',
    emptySubtitle: 'Start a speed test to stream real upload telemetry onto this chart.',
  },
  {
    id: 'latency',
    label: 'HTTP Latency',
    unit: 'ms',
    color: '#60A5FA',
    emptyTitle: 'No http latency samples recorded yet',
    emptySubtitle: 'Start a speed test to stream real http latency telemetry onto this chart.',
  },
];

function getMetricForStage(stage) {
  if (stage === SPEED_TEST_STAGES.PING) return 'latency';
  if (stage === SPEED_TEST_STAGES.UPLOAD) return 'upload';
  if (stage === SPEED_TEST_STAGES.DOWNLOAD) return 'download';
  return null;
}

export const LiveChartStage = memo(function LiveChartStage({
  isDark,
  samplesByMetric = null,
  activeStage = SPEED_TEST_STAGES.IDLE,
  isRunning = false,
}) {
  const { t } = useI18n();
  const [manualTab, setManualTab] = useState(null);

  const stageMetric = isRunning ? getMetricForStage(activeStage) : null;
  const activeMetric = manualTab || stageMetric || 'download';

  const activeConfig = SERIES_TABS.find((tab) => tab.id === activeMetric) || SERIES_TABS[0];
  const samples = useMemo(
    () => samplesByMetric?.[activeMetric] || [],
    [samplesByMetric, activeMetric]
  );
  const hasMeasurements = samples.length > 0;

  const stats = useMemo(
    () => summarizeSeries(samples.map((point) => point.value)),
    [samples]
  );

  const formatMetricValue = activeMetric === 'latency' ? formatLatency : formatSpeed;
  const translatedActiveLabel = t(activeConfig.label);

  const chartData = useMemo(
    () => ({
      labels: hasMeasurements
        ? samples.map((point) => point.label)
        : ['0s', '2s', '4s', '6s', '8s'],
      datasets: [
        {
          label: `${translatedActiveLabel} (${activeConfig.unit})`,
          data: hasMeasurements ? samples.map((point) => point.value) : [],
          borderColor: activeConfig.color,
          backgroundColor: `${activeConfig.color}22`,
          borderWidth: 2,
          tension: 0.3,
          fill: true,
          pointRadius: hasMeasurements && samples.length <= 20 ? 3 : 0,
          pointHoverRadius: 4,
        },
      ],
    }),
    [activeConfig.color, activeConfig.unit, hasMeasurements, samples, translatedActiveLabel]
  );

  const chartOptions = useMemo(
    () => ({
      responsive: true,
      maintainAspectRatio: false,
      animation: isRunning ? false : { duration: 180 },
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: hasMeasurements,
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
          suggestedMax: hasMeasurements ? undefined : activeMetric === 'latency' ? 100 : 200,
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
    [activeMetric, hasMeasurements, isDark, isRunning]
  );

  const handleSelectTab = (tabId) => {
    setManualTab(tabId);
  };

  return (
    <section
      aria-label={t('Live Performance Graph')}
      className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] p-5 sm:p-6"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {t('Real-Time Throughput & Latency Graph')}
          </h2>
          {hasMeasurements ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
              <span>
                {t('Avg {value} {unit}', {
                  value: formatMetricValue(stats.average),
                  unit: activeConfig.unit,
                })}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t('Max {value} {unit}', {
                  value: formatMetricValue(stats.max),
                  unit: activeConfig.unit,
                })}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {t('Min {value} {unit}', {
                  value: formatMetricValue(stats.min),
                  unit: activeConfig.unit,
                })}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {stats.count === 1
                  ? t('{count} sample', { count: stats.count })
                  : t('{count} samples', { count: stats.count })}
              </span>
            </div>
          ) : (
            <p className="mt-1 text-xs text-slate-500 dark:text-[#94A3B8]">
              {t('Plots real byte-transfer intervals and HTTP round-trip probes as measurements arrive.')}
            </p>
          )}
        </div>

        {/* Interactive Series Switcher */}
        <div
          role="tablist"
          aria-label={t('Performance graph metric selector')}
          className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#080B12] p-1 self-start"
        >
          {SERIES_TABS.map((tab) => {
            const selected = activeMetric === tab.id;
            const count = samplesByMetric?.[tab.id]?.length || 0;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => handleSelectTab(tab.id)}
                className={`min-h-[40px] sm:min-h-[32px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                  selected
                    ? 'bg-white dark:bg-[#101622] text-slate-900 dark:text-[#F8FAFC] shadow-sm'
                    : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                }`}
              >
                {t(tab.label)}
                {count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative mt-6 h-56 w-full">
        <Suspense fallback={<div className="h-full w-full" aria-hidden="true" />}>
          <LazyLineChart data={chartData} options={chartOptions} />
        </Suspense>
        {!hasMeasurements && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-4">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              {t(activeConfig.emptyTitle)}
            </p>
            <p className="mt-1 max-w-md text-xs text-slate-500 dark:text-[#94A3B8]">
              {t(activeConfig.emptySubtitle)}
            </p>
          </div>
        )}
      </div>
    </section>
  );
});
