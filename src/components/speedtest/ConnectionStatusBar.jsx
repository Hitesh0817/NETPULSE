import { RefreshCw, Server, Wifi, WifiOff } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';

export function ConnectionStatusBar({
  health,
  healthLoading,
  healthError,
  networkInfo,
  onRefreshHealth,
}) {
  const { t } = useI18n();
  const serverName = health?.server?.name || 'Primary NETPULSE Node';
  const serverLocation = health?.server?.location || 'Application Host';
  const isReachable = Boolean(health && health.status === 'ok' && !healthError);

  const connectionLabel = !networkInfo.online
    ? t('Offline')
    : healthLoading
      ? t('Checking server...')
      : isReachable
        ? t('Connected ({rtt} ms HTTP RTT)', { rtt: health.measuredHttpRttMs })
        : t('Server unreachable');

  const browserHint = networkInfo.supported
    ? [
        networkInfo.effectiveType ? networkInfo.effectiveType.toUpperCase() : null,
        networkInfo.downlinkEstimateMbps !== null
          ? `~${networkInfo.downlinkEstimateMbps} Mbps`
          : null,
        networkInfo.rttEstimateMs !== null ? `~${networkInfo.rttEstimateMs} ms` : null,
      ]
        .filter(Boolean)
        .join(' · ') || t('Available (no active estimate)')
    : t('Not exposed by this browser');

  return (
    <section
      aria-label={t('Test server and connection status')}
      className="rounded-xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] p-5"
    >
      <div className="grid grid-cols-1 gap-5 md:grid-cols-3 md:divide-x rtl:md:divide-x-reverse md:divide-slate-200 dark:md:divide-slate-800/80">
        {/* Selected Server */}
        <div className="flex items-start gap-3">
          <Server
            className="mt-0.5 h-4 w-4 shrink-0 text-[#3B82F6]"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              {t('Selected Test Server')}
            </p>
            <p className="mt-1 truncate text-sm font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {serverName}
            </p>
            <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-[#94A3B8]">
              {serverLocation}
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              {isReachable ? t('Available') : healthLoading ? t('Verifying') : t('Unavailable')}
            </p>
          </div>
        </div>

        {/* Live Connection Status */}
        <div className="flex items-start gap-3 md:ps-5">
          {networkInfo.online && isReachable ? (
            <Wifi
              className="mt-0.5 h-4 w-4 shrink-0 text-[#06B6D4]"
              aria-hidden="true"
            />
          ) : (
            <WifiOff
              className="mt-0.5 h-4 w-4 shrink-0 text-amber-500"
              aria-hidden="true"
            />
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                {t('Connection Status')}
              </p>
              <button
                type="button"
                onClick={onRefreshHealth}
                disabled={healthLoading}
                className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 px-2 -my-2 -me-2 sm:px-0 sm:my-0 sm:me-0 text-xs font-medium text-[#3B82F6] hover:text-blue-400 disabled:opacity-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
              >
                <RefreshCw
                  className={`h-3 w-3 ${healthLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {t('Refresh')}
              </button>
            </div>
            <p className="mt-1 break-words font-mono text-sm font-medium text-slate-900 dark:text-[#F8FAFC] tabular-nums">
              {connectionLabel}
            </p>
            <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-[#94A3B8]">
              {healthError
                ? t(healthError)
                : health?.database?.state === 'connected'
                  ? t('MongoDB history storage connected')
                  : t('Guest mode active · MongoDB awaiting MONGODB_URI')}
            </p>
          </div>
        </div>

        {/* Device-Reported Browser Hint */}
        <div className="flex items-start gap-3 md:ps-5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
              {t('Device-Reported Estimate')}
            </p>
            <p className="mt-1 break-words font-mono text-sm font-medium text-slate-900 dark:text-[#F8FAFC] tabular-nums">
              {browserHint}
            </p>
            <p className="mt-0.5 break-words text-xs text-slate-500 dark:text-[#94A3B8]">
              {t('Browser Network API hint — not measured throughput')}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
