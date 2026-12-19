import { useCallback } from 'react';
import { motion } from 'framer-motion';
import { AlertCircle, CheckCircle2, Database, Info, Loader2 } from 'lucide-react';
import { SPEED_TEST_STAGES } from '../engine/index.js';
import { useI18n } from '../i18n/I18nContext.jsx';
import { useSpeedTest } from '../hooks/useSpeedTest.js';
import { useServerSelection } from '../hooks/useServerSelection.js';
import { SpeedometerGauge } from '../components/speedtest/SpeedometerGauge.jsx';
import { TestProgressPanel } from '../components/speedtest/TestProgressPanel.jsx';
import { ServerSelector } from '../components/speedtest/ServerSelector.jsx';
import { MetricCard } from '../components/speedtest/MetricCard.jsx';
import { ConnectionStatusBar } from '../components/speedtest/ConnectionStatusBar.jsx';
import { LiveChartStage } from '../components/speedtest/LiveChartStage.jsx';
import { formatLatency, formatSpeed } from '../utils/formatters.js';

export function DashboardPage({
  isDark,
  health,
  healthLoading,
  healthError,
  networkInfo,
  onRefreshHealth,
  onTestComplete,
  saveStatus = null,
  onResetSaveStatus,
  onNavigateToHistory,
}) {
  const { t } = useI18n();
  const {
    manifest,
    servers,
    selectionMode,
    selectedServer,
    loading: serversLoading,
    probing: serversProbing,
    error: serverError,
    refreshServers,
    setAutoMode,
    selectManualServer,
  } = useServerSelection();

  const {
    stage,
    isRunning,
    progress,
    startedAtMs,
    elapsedMs,
    liveGaugeMbps,
    metrics,
    chartSeries,
    result,
    error: testError,
    activeServer,
    startTest,
    cancelTest,
  } = useSpeedTest({ onTestComplete });

  const effectiveServer = activeServer || selectedServer || health?.server || null;

  const handleStartTest = useCallback(() => {
    if (isRunning) {
      return;
    }
    onResetSaveStatus?.();
    startTest({ server: selectedServer || health?.server || null });
  }, [health?.server, isRunning, onResetSaveStatus, selectedServer, startTest]);

  const packetLossDisplay =
    metrics.packetLossStatus === 'measured' && typeof metrics.packetLossPercent === 'number'
      ? metrics.packetLossPercent.toFixed(1)
      : 'N/A';

  const observedPeakMbps = Math.max(
    metrics.downloadPeakMbps ?? 0,
    metrics.uploadPeakMbps ?? 0,
    liveGaugeMbps ?? 0,
    result?.downloadMbps ?? 0,
    result?.uploadMbps ?? 0
  );

  const saveStatusText = saveStatus?.messageTemplate
    ? t(saveStatus.messageTemplate, {
        ...(saveStatus.messageVars || {}),
        reason: saveStatus.messageVars?.reason ? t(saveStatus.messageVars.reason) : '',
      })
    : saveStatus?.message
      ? t(saveStatus.message)
      : '';

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6 lg:px-8">
      {/* Main Live Speed Test Instrument */}
      <motion.section
        aria-label={t('Speed Test Instrument')}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#101622] px-4 py-7 sm:px-10 sm:py-12"
      >
        <div className="mx-auto max-w-2xl text-center">
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-3xl lg:text-4xl">
            {t('Measure Your Real Connection Performance')}
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-[#94A3B8]">
            {t(
              'Direct multi-stream download, server-confirmed upload, HTTP latency, and jitter diagnostics with zero synthetic estimates.'
            )}
          </p>
        </div>

        <div className="mt-8">
          <SpeedometerGauge
            speedMbps={liveGaugeMbps}
            pingMs={metrics.pingMs}
            peakSpeedMbps={observedPeakMbps}
            finalDownloadMbps={result?.downloadMbps ?? null}
            finalUploadMbps={result?.uploadMbps ?? null}
            uploadByteSource={metrics.uploadByteSource}
            stage={stage}
            isRunning={isRunning}
            disabled={!networkInfo.online || (serversLoading && !effectiveServer)}
            onStartTest={handleStartTest}
            onCancelTest={cancelTest}
          />
        </div>

        {/* Live Error Banner */}
        {testError && (
          <div
            role="alert"
            className="mx-auto mt-8 flex max-w-2xl items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3.5 text-start text-slate-900 dark:text-[#F8FAFC]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
            <div className="text-xs sm:text-sm">
              <p className="font-semibold">{t('Speed Test Error')}</p>
              <p className="mt-1 text-slate-700 dark:text-[#94A3B8]">{t(testError.message)}</p>
            </div>
          </div>
        )}

        {/* Cancellation Banner */}
        {stage === SPEED_TEST_STAGES.CANCELLED && !testError && (
          <div
            role="status"
            aria-live="polite"
            className="mx-auto mt-8 flex max-w-2xl items-start gap-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-[#080B12] px-4 py-3.5 text-start text-slate-900 dark:text-[#F8FAFC]"
          >
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#3B82F6]" aria-hidden="true" />
            <div className="text-xs sm:text-sm">
              <p className="font-semibold">{t('Speed Test Cancelled')}</p>
              <p className="mt-1 text-slate-600 dark:text-[#94A3B8]">
                {t(
                  'Active network streams were aborted cleanly and no incomplete result was saved. Select Retest when ready to run a new measurement.'
                )}
              </p>
            </div>
          </div>
        )}

        {/* Stage Progress, Elapsed Time, Server Info, and Copy Results */}
        <TestProgressPanel
          stage={stage}
          isRunning={isRunning}
          progress={progress}
          startedAtMs={startedAtMs}
          elapsedMs={elapsedMs}
          selectedServer={effectiveServer}
          result={result}
        />

        {/* Result Persistence Status Banner */}
        {saveStatus && saveStatus.state !== 'idle' && stage === SPEED_TEST_STAGES.COMPLETE && (
          <div
            role={saveStatus.state === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`mx-auto mt-4 flex max-w-2xl flex-col gap-3 rounded-xl border px-4 py-3 text-start sm:flex-row sm:items-center sm:justify-between ${
              saveStatus.state === 'saved'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-slate-900 dark:text-[#F8FAFC]'
                : saveStatus.state === 'error'
                  ? 'border-red-500/30 bg-red-500/10 text-slate-900 dark:text-[#F8FAFC]'
                  : saveStatus.state === 'guest-temporary'
                    ? 'border-amber-500/30 bg-amber-500/10 text-slate-900 dark:text-[#F8FAFC]'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#080B12] text-slate-900 dark:text-[#F8FAFC]'
            }`}
          >
            <div className="flex items-start gap-2.5 text-xs">
              {saveStatus.state === 'saving' ? (
                <Loader2
                  className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#3B82F6]"
                  aria-hidden="true"
                />
              ) : saveStatus.state === 'saved' ? (
                <CheckCircle2
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500"
                  aria-hidden="true"
                />
              ) : saveStatus.state === 'error' ? (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" aria-hidden="true" />
              ) : (
                <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" aria-hidden="true" />
              )}
              <p className="leading-relaxed">{saveStatusText}</p>
            </div>

            {onNavigateToHistory &&
              (saveStatus.state === 'saved' || saveStatus.state === 'guest-temporary') && (
                <button
                  type="button"
                  onClick={onNavigateToHistory}
                  className="inline-flex min-h-[44px] sm:min-h-[34px] items-center shrink-0 self-start sm:self-auto rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#101622] px-3 py-1.5 text-xs font-medium text-slate-800 dark:text-[#F8FAFC] hover:border-[#3B82F6] transition-colors whitespace-nowrap"
                >
                  {t('View History')}
                </button>
              )}
          </div>
        )}
      </motion.section>

      {/* Five Live Metric Cards */}
      <section aria-label={t('Network Performance Metrics')}>
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-base font-semibold text-slate-900 dark:text-[#F8FAFC]">
            {t('Measured Metrics')}
          </h2>
          <span className="text-xs text-slate-500 dark:text-[#94A3B8]">
            {stage === SPEED_TEST_STAGES.COMPLETE
              ? t('Final results from completed network transfers')
              : isRunning
                ? t('Updating live from active network streams')
                : t('Unmeasured until a live speed test runs')}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-6 xl:grid-cols-5">
          <MetricCard
            className="md:col-span-2 xl:col-span-1"
            label={t('Download Speed')}
            value={formatSpeed(metrics.downloadMbps)}
            unit="Mbps"
            accent="blue"
            isActive={stage === SPEED_TEST_STAGES.DOWNLOAD}
            secondary={
              metrics.downloadPeakMbps !== null
                ? t('Peak {speed} Mbps', { speed: formatSpeed(metrics.downloadPeakMbps) })
                : null
            }
            detail={t('Multi-stream byte transfer rate from the selected test node.')}
          />
          <MetricCard
            className="md:col-span-2 xl:col-span-1"
            label={t('Upload Speed')}
            value={formatSpeed(metrics.uploadMbps)}
            unit="Mbps"
            accent="cyan"
            isActive={stage === SPEED_TEST_STAGES.UPLOAD}
            secondary={
              metrics.uploadPeakMbps !== null
                ? t('Peak {speed} Mbps', { speed: formatSpeed(metrics.uploadPeakMbps) })
                : null
            }
            detail={t('In-memory payload throughput confirmed by the backend node.')}
          />
          <MetricCard
            className="md:col-span-2 xl:col-span-1"
            label={t('Ping (HTTP)')}
            value={formatLatency(metrics.pingMs)}
            unit="ms"
            accent="neutral"
            isActive={stage === SPEED_TEST_STAGES.PING}
            secondary={
              result?.details?.ping
                ? t('Min {min} · Max {max} ms', {
                    min: formatLatency(result.details.ping.minMs),
                    max: formatLatency(result.details.ping.maxMs),
                  })
                : null
            }
            detail={t('Average HTTP round-trip latency across uncached probes.')}
          />
          <MetricCard
            className="md:col-span-3 xl:col-span-1"
            label={t('Jitter')}
            value={formatLatency(metrics.jitterMs)}
            unit="ms"
            accent="neutral"
            isActive={stage === SPEED_TEST_STAGES.PING}
            detail={t('Mean absolute variation between consecutive HTTP RTT samples.')}
          />
          <MetricCard
            className="sm:col-span-2 md:col-span-3 xl:col-span-1"
            label={t('Packet Loss')}
            value={packetLossDisplay}
            unit="%"
            accent="neutral"
            detail={t('Reported only when sequence-tracked transport acknowledgements exist.')}
          />
        </div>
      </section>

      {/* Real-Time Chart.js Telemetry Stage */}
      <LiveChartStage
        isDark={isDark}
        samplesByMetric={chartSeries}
        activeStage={stage}
        isRunning={isRunning}
      />

      {/* Test Server Selection Panel */}
      <ServerSelector
        manifest={manifest}
        servers={servers}
        selectionMode={selectionMode}
        selectedServer={selectedServer}
        loading={serversLoading}
        probing={serversProbing}
        error={serverError}
        disabled={isRunning}
        onSelectAuto={setAutoMode}
        onSelectManual={selectManualServer}
        onRefresh={refreshServers}
      />

      {/* Connection Status & Explicitly Labeled Device Estimate */}
      <ConnectionStatusBar
        health={health}
        healthLoading={healthLoading}
        healthError={healthError}
        networkInfo={networkInfo}
        onRefreshHealth={onRefreshHealth}
      />
    </div>
  );
}
