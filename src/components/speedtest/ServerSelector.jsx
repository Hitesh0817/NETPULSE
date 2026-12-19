import { memo } from 'react';
import { RefreshCw, Server } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { formatLatency } from '../../utils/formatters.js';

export const ServerSelector = memo(function ServerSelector({
  manifest,
  servers,
  selectionMode,
  selectedServer,
  loading,
  probing,
  error,
  disabled,
  onSelectAuto,
  onSelectManual,
  onRefresh,
}) {
  const { t } = useI18n();
  const isBusy = loading || probing;

  return (
    <section
      aria-label={t('Test Server Selection')}
      className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: Active Server Info */}
        <div className="flex items-start gap-3 min-w-0">
          <Server className="mt-0.5 h-4 w-4 shrink-0 text-[#3B82F6]" aria-hidden="true" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              <span className="font-medium">{t('Test Server')}</span>
              <span aria-hidden="true">·</span>
              <span>
                {manifest?.mode === 'multi-server'
                  ? t('Multi-server pool')
                  : t('Single-server host')}
              </span>
              {selectedServer?.measuredLatencyMs !== null &&
                selectedServer?.measuredLatencyMs !== undefined && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      dir="ltr"
                      className="font-mono tabular-nums text-[#2563EB] dark:text-[#06B6D4]"
                    >
                      {t('{latency} ms HTTP RTT', {
                        latency: formatLatency(selectedServer.measuredLatencyMs),
                      })}
                    </span>
                  </>
                )}
            </div>

            <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {selectedServer?.name ||
                (loading ? t('Loading configured server...') : t('Unavailable'))}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#94A3B8]">
              {selectedServer
                ? `${selectedServer.location} · ${
                    selectedServer.available ? t('Available') : t('Unavailable')
                  }`
                : error
                  ? t(error)
                  : t('Waiting for GET /api/speedtest/servers')}
            </p>
          </div>
        </div>

        {/* Right: Auto/Manual Controls + Server Dropdown + Re-probe */}
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2.5 sm:gap-3 lg:w-auto lg:shrink-0">
          <div
            role="group"
            aria-label={t('Server selection mode')}
            className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#080B12] p-1"
          >
            <button
              type="button"
              disabled={disabled || isBusy}
              onClick={onSelectAuto}
              aria-pressed={selectionMode === 'auto'}
              className={`min-h-[40px] sm:min-h-[32px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                selectionMode === 'auto'
                  ? 'bg-white dark:bg-[#101622] text-slate-900 dark:text-[#F8FAFC] shadow-sm'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
              }`}
            >
              {t('Auto')}
            </button>
            <button
              type="button"
              disabled={disabled || isBusy || servers.length === 0}
              onClick={() => onSelectManual(selectedServer?.id || servers[0]?.id)}
              aria-pressed={selectionMode === 'manual'}
              className={`min-h-[40px] sm:min-h-[32px] rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                selectionMode === 'manual'
                  ? 'bg-white dark:bg-[#101622] text-slate-900 dark:text-[#F8FAFC] shadow-sm'
                  : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
              }`}
            >
              {t('Manual')}
            </button>
          </div>

          <label className="sr-only" htmlFor="netpulse-server-select">
            {t('Choose test server')}
          </label>
          <select
            id="netpulse-server-select"
            aria-label={t('Select test server')}
            disabled={disabled || isBusy || servers.length === 0}
            value={selectedServer?.id || ''}
            onChange={(event) => onSelectManual(event.target.value)}
            className="min-h-[44px] sm:min-h-[36px] w-full sm:w-auto sm:max-w-[260px] min-w-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080B12] px-3 py-2 text-sm sm:text-xs font-medium text-slate-900 dark:text-[#F8FAFC] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          >
            {servers.length === 0 ? (
              <option value="">{t('No configured servers')}</option>
            ) : (
              servers.map((server) => (
                <option key={server.id} value={server.id} disabled={!server.available}>
                  {server.name} — {server.location}
                </option>
              ))
            )}
          </select>

          <button
            type="button"
            disabled={disabled || isBusy}
            onClick={() => onRefresh()}
            className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#080B12] px-3 py-2 text-xs font-medium text-slate-700 dark:text-[#F8FAFC] hover:border-[#3B82F6] disabled:opacity-50 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {probing ? t('Probing...') : t('Probe')}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 text-xs text-amber-600 dark:text-amber-400">
          {t(error)}
        </p>
      )}
    </section>
  );
});
