import { memo, useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { SPEED_TEST_STAGES } from '../../engine/index.js';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { formatLatency, formatSpeed } from '../../utils/formatters.js';

function LiveElapsedClock({ isRunning, startedAtMs, elapsedMs }) {
  const [liveElapsedMs, setLiveElapsedMs] = useState(0);

  useEffect(() => {
    if (!isRunning || startedAtMs === null || startedAtMs === undefined) {
      return undefined;
    }

    const update = () => {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      setLiveElapsedMs(Math.max(0, Math.round(now - startedAtMs)));
    };
    update();

    const timer = window.setInterval(update, 100);
    return () => {
      window.clearInterval(timer);
    };
  }, [isRunning, startedAtMs]);

  const effectiveMs =
    isRunning && startedAtMs !== null && startedAtMs !== undefined ? liveElapsedMs : elapsedMs || 0;
  return <span>{(effectiveMs / 1000).toFixed(1)}s</span>;
}

const PIPELINE_STAGES = [
  { id: SPEED_TEST_STAGES.PING, label: 'Ping (HTTP)' },
  { id: SPEED_TEST_STAGES.DOWNLOAD, label: 'Download' },
  { id: SPEED_TEST_STAGES.UPLOAD, label: 'Upload' },
  { id: SPEED_TEST_STAGES.COMPLETE, label: 'Complete' },
];

function getStageRank(stage) {
  switch (stage) {
    case SPEED_TEST_STAGES.PING:
      return 0;
    case SPEED_TEST_STAGES.DOWNLOAD:
      return 1;
    case SPEED_TEST_STAGES.UPLOAD:
      return 2;
    case SPEED_TEST_STAGES.COMPLETE:
      return 3;
    default:
      return -1;
  }
}

function buildCopySummary(result, server, t) {
  const serverLabel = server ? `${server.name} (${server.location})` : 'Primary NETPULSE Node';
  const packetLossText =
    result.packetLossStatus === 'measured' && typeof result.packetLossPercent === 'number'
      ? `${result.packetLossPercent.toFixed(1)}%`
      : 'N/A';

  return [
    t('NETPULSE Speed Test Results'),
    `${t('Download')}: ${formatSpeed(result.downloadMbps)} Mbps`,
    `${t('Upload')}: ${formatSpeed(result.uploadMbps)} Mbps`,
    `${t('Ping (HTTP)')}: ${formatLatency(result.pingMs)} ms`,
    `${t('Jitter')}: ${formatLatency(result.jitterMs)} ms`,
    `${t('Packet Loss')}: ${packetLossText}`,
    `${t('Server')}: ${serverLabel}`,
    `${t('Timestamp')}: ${result.completedAt || new Date().toISOString()}`,
  ].join('\n');
}

export const TestProgressPanel = memo(function TestProgressPanel({
  stage,
  isRunning,
  progress,
  startedAtMs = null,
  elapsedMs = 0,
  selectedServer,
  result,
}) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const currentRank = getStageRank(stage);
  const percent = Math.min(100, Math.max(0, progress?.overallPercent ?? 0));
  const isComplete = stage === SPEED_TEST_STAGES.COMPLETE && Boolean(result);

  const handleCopyResults = async () => {
    if (!result) return;
    const summaryText = buildCopySummary(result, selectedServer || result.server, t);

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(summaryText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // Clipboard API may be restricted in some sandbox contexts
    }
  };

  if (stage === SPEED_TEST_STAGES.IDLE) {
    return null;
  }

  return (
    <div
      aria-label={t('Speed test progress')}
      className="mx-auto mt-8 max-w-2xl border-t border-slate-200/80 dark:border-slate-800/80 pt-6"
    >
      {/* Top Row: Stage Steps + Progress/Elapsed */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <ol
          className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
          aria-label={t('Test stages')}
        >
          {PIPELINE_STAGES.map((step, idx) => {
            const isDone = currentRank > idx || (isComplete && idx === 3);
            const isCurrent = currentRank === idx && !isComplete;
            const label = t(step.label);

            return (
              <li
                key={step.id}
                aria-current={isCurrent ? 'step' : undefined}
                className={`font-medium transition-colors ${
                  isCurrent
                    ? 'text-[#3B82F6] dark:text-[#06B6D4]'
                    : isDone
                      ? 'text-slate-900 dark:text-[#F8FAFC]'
                      : 'text-slate-400 dark:text-slate-600'
                }`}
              >
                {isCurrent
                  ? t('{label} (Active)', { label })
                  : isDone
                    ? t('{label} (Done)', { label })
                    : label}
              </li>
            );
          })}
        </ol>

        <div
          dir="ltr"
          className="flex items-center gap-3 font-mono text-xs text-slate-600 dark:text-[#94A3B8] tabular-nums"
        >
          <span>{percent}%</span>
          <span aria-hidden="true">·</span>
          <LiveElapsedClock isRunning={isRunning} startedAtMs={startedAtMs} elapsedMs={elapsedMs} />
        </div>
      </div>

      {/* Progress Bar */}
      <div
        role="progressbar"
        aria-label={t('Overall speed test progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
      >
        <div
          className="h-full rounded-full bg-gradient-to-r from-[#3B82F6] to-[#06B6D4] transition-transform duration-150 ease-out ltr:origin-left rtl:origin-right"
          style={{ transform: `scaleX(${percent / 100})` }}
        />
      </div>

      {/* Bottom Metadata & Copy Results Action */}
      <div className="mt-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-500 dark:text-[#94A3B8]">
        <div className="min-w-0 break-words">
          <span>
            {t('Server:')}{' '}
            <strong className="font-medium text-slate-800 dark:text-[#F8FAFC]">
              {selectedServer?.name || 'Primary NETPULSE Node'}
            </strong>
          </span>
          {selectedServer?.location && (
            <>
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              <span>{selectedServer.location}</span>
            </>
          )}
          {isComplete && result?.details?.upload?.byteSource === 'server-confirmed' && (
            <>
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              <span>{t('Upload confirmed by server')}</span>
            </>
          )}
        </div>

        {isComplete && !isRunning && (
          <button
            type="button"
            onClick={handleCopyResults}
            className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 self-start sm:self-auto rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#080B12] px-3.5 py-2 sm:px-3 sm:py-1.5 text-xs font-medium text-slate-700 dark:text-[#F8FAFC] hover:border-[#3B82F6] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#06B6D4]" aria-hidden="true" />
                {t('Copied Results')}
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                {t('Copy Results')}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
});
