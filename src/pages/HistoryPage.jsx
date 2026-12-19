import { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Database,
  Download,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { useI18n } from '../i18n/I18nContext.jsx';
import { HistoryAnalyticsPanel } from '../components/history/HistoryAnalyticsPanel.jsx';
import { HistoryChartsPanel } from '../components/history/HistoryChartsPanel.jsx';
import { downloadHistoryCsv } from '../utils/csvExport.js';
import { formatLatency, formatSpeed, formatUptime } from '../utils/formatters.js';

function formatRecordedDate(isoString, locale = undefined) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toLocaleString(locale || undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDurationSeconds(durationMs) {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs <= 0) {
    return '—';
  }
  return `${(durationMs / 1000).toFixed(1)}s`;
}

export function HistoryPage({
  isDark = true,
  health,
  healthLoading,
  onRefreshHealth,
  onNavigateToTest,
  history,
}) {
  const { t, language } = useI18n();
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [exportNotice, setExportNotice] = useState(null);

  const {
    records = [],
    analyticsRecords = [],
    storageMode = 'loading',
    isPersistent = false,
    pagination = {
      page: 1,
      limit: 10,
      totalCount: 0,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    },
    loading = false,
    mutating = false,
    error = null,
    loadHistory,
    deleteResult,
    clearHistory,
    goToPage,
    changeLimit,
  } = history || {};

  const handleRefreshAll = () => {
    onRefreshHealth?.();
    loadHistory?.();
  };

  const handleExportCsv = () => {
    if (!analyticsRecords || analyticsRecords.length === 0) {
      setExportNotice({ key: 'No completed test records available to export.', vars: {} });
      return;
    }
    const exported = downloadHistoryCsv(analyticsRecords);
    if (exported) {
      setExportNotice({
        key:
          analyticsRecords.length === 1
            ? 'Exported {count} record to CSV.'
            : 'Exported {count} records to CSV.',
        vars: { count: analyticsRecords.length },
      });
      setTimeout(() => setExportNotice(null), 4000);
    }
  };

  const handleDeleteRow = async (id) => {
    setDeletingId(id);
    try {
      await deleteResult?.(id);
    } finally {
      setDeletingId(null);
    }
  };

  const handleConfirmClearAll = async () => {
    const cleared = await clearHistory?.();
    if (cleared) {
      setConfirmingClear(false);
    }
  };

  const dbState = health?.database?.state || (isPersistent ? 'connected' : 'not_configured');
  const exportMessageText = exportNotice ? t(exportNotice.key, exportNotice.vars) : null;

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
            {t('Test History')}
          </h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-[#94A3B8]">
            {t(
              'Inspect completed speed test records, long-term throughput trends, and exportable CSV diagnostics.'
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={loading || healthLoading}
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#101622] px-4 py-2 text-xs font-medium text-slate-700 dark:text-[#F8FAFC] hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loading || healthLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {t('Refresh')}
          </button>

          <button
            type="button"
            onClick={onNavigateToTest}
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-2 rounded-lg bg-[#3B82F6] px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 transition-colors whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
            {t('Speed Test')}
          </button>
        </div>
      </div>

      {/* Honest Storage Mode Banner */}
      <section
        aria-label={t('History Storage Status')}
        className={`rounded-xl border p-5 ${
          isPersistent
            ? 'border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622]'
            : 'border-amber-500/30 bg-amber-500/5 dark:bg-amber-500/10'
        }`}
      >
        <div className="flex items-start gap-3">
          {isPersistent ? (
            <Database className="mt-0.5 h-5 w-5 shrink-0 text-[#3B82F6]" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
          )}
          <div className="min-w-0 text-sm break-words">
            <p className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {storageMode === 'loading'
                ? t('Checking History Storage...')
                : isPersistent
                  ? t('Persistent MongoDB History')
                  : t('Guest Mode — Temporary Browser Session History')}
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              {storageMode === 'loading'
                ? t('Connecting to the backend history service.')
                : isPersistent
                  ? t(
                      'Connected to MongoDB ({dbState}). Completed speed tests are persisted server-side. Backend uptime: {uptime}.',
                      {
                        dbState,
                        uptime: formatUptime(health?.uptimeSeconds),
                      }
                    )
                  : t(
                      'MongoDB is not configured or currently unavailable. Completed speed tests are kept only in this browser tab session and are not permanently persisted to a database. Configure MONGODB_URI on the server to enable persistent MongoDB storage.'
                    )}
            </p>
          </div>
        </div>
      </section>

      {/* Error State Banner */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3.5 text-slate-900 dark:text-[#F8FAFC]"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
          <div className="text-xs sm:text-sm">
            <p className="font-semibold">{t('History Request Failed')}</p>
            <p className="mt-1 text-slate-700 dark:text-[#94A3B8]">{t(error)}</p>
          </div>
        </div>
      )}

      {/* Analytics KPI Summary & Trend */}
      <HistoryAnalyticsPanel records={analyticsRecords} totalCount={pagination.totalCount} />

      {/* Historical Chart.js Trends */}
      <HistoryChartsPanel records={analyticsRecords} isDark={isDark} />

      {/* History Records Table & Management Controls */}
      <section
        aria-label={t('Recorded Speed Tests')}
        className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622]"
      >
        <div className="flex flex-col gap-3 border-b border-slate-200 dark:border-slate-800/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {t('Recorded Speed Tests')}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              {pagination.totalCount === 0
                ? t('No completed speed tests recorded.')
                : pagination.totalCount === 1
                  ? t('Showing page {page} of {totalPages} ({count} total record)', {
                      page: pagination.page,
                      totalPages: pagination.totalPages,
                      count: pagination.totalCount,
                    })
                  : t('Showing page {page} of {totalPages} ({count} total records)', {
                      page: pagination.page,
                      totalPages: pagination.totalPages,
                      count: pagination.totalCount,
                    })}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-[#94A3B8]">
              <span>{t('Per page')}</span>
              <select
                aria-label={t('Results per page')}
                value={pagination.limit}
                onChange={(e) => changeLimit?.(Number(e.target.value))}
                disabled={loading || mutating}
                className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080B12] px-3 py-2 sm:px-2.5 sm:py-1.5 font-mono text-sm sm:text-xs text-slate-900 dark:text-[#F8FAFC]"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
              </select>
            </label>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={analyticsRecords.length === 0 || loading}
              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080B12] px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-slate-700 dark:text-[#F8FAFC] hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Export CSV')}
            </button>

            <button
              type="button"
              onClick={() => setConfirmingClear(true)}
              disabled={pagination.totalCount === 0 || mutating || loading}
              className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-500/20 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('Clear History')}
            </button>
          </div>
        </div>

        {/* Export Feedback */}
        {exportMessageText && (
          <div
            role="status"
            aria-live="polite"
            className="border-b border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-[#080B12] px-5 py-2.5 text-xs text-slate-700 dark:text-slate-300"
          >
            {exportMessageText}
          </div>
        )}

        {/* Explicit Inline Clear-All Confirmation Safeguard */}
        {confirmingClear && (
          <div
            role="alertdialog"
            aria-label={t('Confirm clearing all test history')}
            className="flex flex-col gap-3 border-b border-red-500/30 bg-red-500/10 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="text-xs sm:text-sm text-slate-900 dark:text-[#F8FAFC]">
              <p className="font-semibold">{t('Confirm Clear All History')}</p>
              <p className="mt-0.5 text-xs text-slate-700 dark:text-[#94A3B8]">
                {isPersistent
                  ? pagination.totalCount === 1
                    ? t(
                        'This will remove all {count} record from MongoDB persistent storage. This action cannot be undone.',
                        { count: pagination.totalCount }
                      )
                    : t(
                        'This will remove all {count} records from MongoDB persistent storage. This action cannot be undone.',
                        { count: pagination.totalCount }
                      )
                  : pagination.totalCount === 1
                    ? t(
                        'This will remove all {count} record from your temporary browser session. This action cannot be undone.',
                        { count: pagination.totalCount }
                      )
                    : t(
                        'This will remove all {count} records from your temporary browser session. This action cannot be undone.',
                        { count: pagination.totalCount }
                      )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmingClear(false)}
                disabled={mutating}
                className="min-h-[44px] sm:min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#101622] px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-slate-700 dark:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {t('Cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmClearAll}
                disabled={mutating}
                className="min-h-[44px] sm:min-h-[36px] rounded-lg bg-red-600 px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50 transition-colors"
              >
                {mutating ? t('Clearing...') : t('Confirm Clear All')}
              </button>
            </div>
          </div>
        )}

        {/* Table Content (responsive 2-col cards on <768px, structured table on md+) */}
        <div className="md:overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead className="hidden md:table-header-group border-b border-slate-200 dark:border-slate-800/80 text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              <tr>
                <th className="px-3 lg:px-5 py-3.5 text-start">{t('Date & Time')}</th>
                <th className="px-3 lg:px-5 py-3.5 text-end">{t('Download')}</th>
                <th className="px-3 lg:px-5 py-3.5 text-end">{t('Upload')}</th>
                <th className="px-3 lg:px-5 py-3.5 text-end">{t('Ping (HTTP)')}</th>
                <th className="px-3 lg:px-5 py-3.5 text-end">{t('Jitter')}</th>
                <th className="px-3 lg:px-5 py-3.5 text-end">{t('Packet Loss')}</th>
                <th className="px-3 lg:px-5 py-3.5 text-end">{t('Duration')}</th>
                <th className="px-3 lg:px-5 py-3.5 text-start">{t('Server')}</th>
                <th className="px-3 lg:px-5 py-3.5 text-end">{t('Action')}</th>
              </tr>
            </thead>
            <tbody className="block divide-y divide-slate-200/80 dark:divide-slate-800/70 md:table-row-group">
              {loading ? (
                <tr className="block md:table-row">
                  <td
                    colSpan={9}
                    className="block md:table-cell px-5 py-12 text-center text-sm text-slate-500 dark:text-[#94A3B8]"
                  >
                    {t('Loading recorded speed tests...')}
                  </td>
                </tr>
              ) : records.length === 0 ? (
                <tr className="block md:table-row">
                  <td colSpan={9} className="block md:table-cell px-5 py-14 text-center">
                    <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                      {t('No recorded speed tests yet')}
                    </p>
                    <p className="mx-auto mt-1.5 max-w-md text-xs text-slate-500 dark:text-[#94A3B8]">
                      {t(
                        'NETPULSE never populates placeholder history rows. Complete a live speed test on the dashboard to record real measurements here.'
                      )}
                    </p>
                  </td>
                </tr>
              ) : (
                records.map((record) => {
                  const packetLossDisplay =
                    record.packetLossStatus === 'measured' &&
                    typeof record.packetLossPercent === 'number'
                      ? `${record.packetLossPercent.toFixed(1)}%`
                      : 'N/A';

                  const serverDisplay = record.server?.name || record.server?.id || t('Unknown');
                  const formattedDate =
                    formatRecordedDate(record.testedAt, language) || t('Unknown');
                  const isRowDeleting = deletingId === record.id;
                  const cellLabelClass =
                    'before:block before:mb-0.5 before:font-sans before:text-[11px] before:font-medium before:text-slate-500 dark:before:text-[#94A3B8] before:content-[attr(data-label)] md:before:hidden';

                  return (
                    <tr
                      key={record.id || record.testId}
                      className="grid grid-cols-2 gap-x-4 gap-y-2.5 px-4 py-4 md:table-row md:p-0 hover:bg-slate-50/80 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <td
                        data-label={t('Date & Time')}
                        className={`col-span-2 block md:table-cell whitespace-nowrap md:px-3 lg:px-5 md:py-3.5 text-start font-mono text-xs text-slate-700 dark:text-slate-300 ${cellLabelClass}`}
                      >
                        {formattedDate}
                      </td>
                      <td
                        data-label={t('Download')}
                        className={`block md:table-cell whitespace-nowrap md:px-3 lg:px-5 md:py-3.5 text-start md:text-end font-mono text-xs font-semibold text-[#3B82F6] ${cellLabelClass}`}
                      >
                        <span dir="ltr" className="inline-block tabular-nums">
                          {formatSpeed(record.downloadMbps)} Mbps
                        </span>
                      </td>
                      <td
                        data-label={t('Upload')}
                        className={`block md:table-cell whitespace-nowrap md:px-3 lg:px-5 md:py-3.5 text-start md:text-end font-mono text-xs font-semibold text-[#06B6D4] ${cellLabelClass}`}
                      >
                        <span dir="ltr" className="inline-block tabular-nums">
                          {formatSpeed(record.uploadMbps)} Mbps
                        </span>
                      </td>
                      <td
                        data-label={t('Ping (HTTP)')}
                        className={`block md:table-cell whitespace-nowrap md:px-3 lg:px-5 md:py-3.5 text-start md:text-end font-mono text-xs text-slate-900 dark:text-[#F8FAFC] ${cellLabelClass}`}
                      >
                        <span dir="ltr" className="inline-block tabular-nums">
                          {formatLatency(record.pingMs)} ms
                        </span>
                      </td>
                      <td
                        data-label={t('Jitter')}
                        className={`block md:table-cell whitespace-nowrap md:px-3 lg:px-5 md:py-3.5 text-start md:text-end font-mono text-xs text-slate-700 dark:text-slate-300 ${cellLabelClass}`}
                      >
                        <span dir="ltr" className="inline-block tabular-nums">
                          {formatLatency(record.jitterMs)} ms
                        </span>
                      </td>
                      <td
                        data-label={t('Packet Loss')}
                        className={`block md:table-cell whitespace-nowrap md:px-3 lg:px-5 md:py-3.5 text-start md:text-end font-mono text-xs text-slate-500 dark:text-[#94A3B8] ${cellLabelClass}`}
                      >
                        <span dir="ltr" className="inline-block tabular-nums">
                          {packetLossDisplay}
                        </span>
                      </td>
                      <td
                        data-label={t('Duration')}
                        className={`block md:table-cell whitespace-nowrap md:px-3 lg:px-5 md:py-3.5 text-start md:text-end font-mono text-xs text-slate-500 dark:text-[#94A3B8] ${cellLabelClass}`}
                      >
                        <span dir="ltr" className="inline-block tabular-nums">
                          {formatDurationSeconds(record.durationMs)}
                        </span>
                      </td>
                      <td
                        data-label={t('Server')}
                        className={`col-span-2 block md:table-cell md:px-3 lg:px-5 md:py-3.5 text-start text-xs text-slate-700 dark:text-slate-300 break-words ${cellLabelClass}`}
                      >
                        <span className="font-medium">{serverDisplay}</span>
                        {record.server?.location ? (
                          <span className="ms-1.5 text-slate-500 dark:text-[#94A3B8]">
                            ({record.server.location})
                          </span>
                        ) : null}
                      </td>
                      <td className="col-span-2 flex justify-end pt-1 md:table-cell whitespace-nowrap md:px-3 lg:px-5 md:py-3.5 md:text-end">
                        <button
                          type="button"
                          onClick={() => handleDeleteRow(record.id)}
                          disabled={mutating || isRowDeleting}
                          aria-label={t('Delete test result from {date}', {
                            date: formattedDate,
                          })}
                          className="inline-flex min-h-[44px] md:min-h-0 items-center gap-1 rounded-md px-3 py-2 md:px-2.5 md:py-1 text-xs font-medium text-slate-500 dark:text-[#94A3B8] hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400 disabled:opacity-40 transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{isRowDeleting ? t('Deleting...') : t('Delete')}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        {pagination.totalCount > 0 && (
          <div className="flex flex-col gap-3 border-t border-slate-200 dark:border-slate-800/80 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <span className="font-mono text-xs text-slate-500 dark:text-[#94A3B8] tabular-nums">
              {t('Page {page} of {totalPages} · {count} total', {
                page: pagination.page,
                totalPages: pagination.totalPages,
                count: pagination.totalCount,
              })}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => goToPage?.(pagination.page - 1)}
                disabled={!pagination.hasPrevPage || loading || mutating}
                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080B12] px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-slate-700 dark:text-[#F8FAFC] hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 transition-colors"
              >
                <ChevronLeft className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
                {t('Previous')}
              </button>
              <button
                type="button"
                onClick={() => goToPage?.(pagination.page + 1)}
                disabled={!pagination.hasNextPage || loading || mutating}
                className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#080B12] px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-slate-700 dark:text-[#F8FAFC] hover:border-slate-300 dark:hover:border-slate-700 disabled:opacity-40 transition-colors"
              >
                {t('Next')}
                <ChevronRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
