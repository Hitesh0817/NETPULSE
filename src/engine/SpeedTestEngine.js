import {
  DEFAULT_ENGINE_CONFIG,
  ENGINE_ERROR_CODES,
  SPEED_TEST_STAGES,
  SpeedTestError,
  getMonotonicTimeMs,
  isNavigatorOffline,
} from './constants.js';
import { runPingTest } from './pingTest.js';
import { runDownloadTest } from './downloadTest.js';
import { runUploadTest } from './uploadTest.js';
import { resolveServerEndpoints } from './serverSelection.js';

/**
 * Decoupled, UI-agnostic speed testing orchestrator for NETPULSE.
 * Coordinates repeated HTTP latency/jitter probes, parallel download streams,
 * and parallel upload streams with strict concurrency locking and AbortController cleanup.
 */
export class SpeedTestEngine {
  #isRunning = false;
  #stage = SPEED_TEST_STAGES.IDLE;
  #activeController = null;
  #abortReason = null;

  constructor(defaultConfig = {}) {
    this.defaultConfig = {
      baseUrl: defaultConfig.baseUrl || DEFAULT_ENGINE_CONFIG.baseUrl,
      ping: { ...DEFAULT_ENGINE_CONFIG.ping, ...(defaultConfig.ping || {}) },
      download: { ...DEFAULT_ENGINE_CONFIG.download, ...(defaultConfig.download || {}) },
      upload: { ...DEFAULT_ENGINE_CONFIG.upload, ...(defaultConfig.upload || {}) },
    };
  }

  get isRunning() {
    return this.#isRunning;
  }

  get stage() {
    return this.#stage;
  }

  cancel(reason = ENGINE_ERROR_CODES.TEST_CANCELLED) {
    if (!this.#isRunning || !this.#activeController) {
      return false;
    }

    this.#abortReason = reason;
    this.#activeController.abort();
    return true;
  }

  #setStage(nextStage, onStageChange) {
    this.#stage = nextStage;
    onStageChange?.(nextStage);
  }

  /**
   * Executes a full Ping (HTTP) + Jitter -> Download -> Upload speed test.
   * Rejects immediately if another test is already active on this engine instance.
   */
  async run(options = {}) {
    if (this.#isRunning) {
      throw new SpeedTestError(
        ENGINE_ERROR_CODES.TEST_ALREADY_RUNNING,
        'A speed test is already in progress. Cancel or wait for it to finish before starting another.'
      );
    }

    if (isNavigatorOffline()) {
      const offlineError = new SpeedTestError(
        ENGINE_ERROR_CODES.NETWORK_OFFLINE,
        'Your device is offline. Reconnect to the internet and try again.'
      );
      this.#setStage(SPEED_TEST_STAGES.ERROR, options.onStageChange);
      options.onError?.(offlineError);
      throw offlineError;
    }

    const {
      baseUrl = this.defaultConfig.baseUrl,
      server = null,
      ping: pingOverrides = {},
      download: downloadOverrides = {},
      upload: uploadOverrides = {},
      fetchImpl = globalThis.fetch,
      xhrClass = typeof XMLHttpRequest !== 'undefined' ? XMLHttpRequest : null,
      preferXhr = true,
      signal: externalSignal,
      onStageChange,
      onProgress,
      onLiveSample,
      onComplete,
      onCancel,
      onError,
    } = options;

    if (externalSignal?.aborted) {
      const cancelled = new SpeedTestError(
        ENGINE_ERROR_CODES.TEST_CANCELLED,
        'Speed test was cancelled before starting.'
      );
      this.#setStage(SPEED_TEST_STAGES.CANCELLED, onStageChange);
      onCancel?.(cancelled);
      throw cancelled;
    }

    const controller = new AbortController();
    this.#isRunning = true;
    this.#activeController = controller;
    this.#abortReason = null;

    const onExternalAbort = () => {
      this.#abortReason = ENGINE_ERROR_CODES.TEST_CANCELLED;
      controller.abort();
    };
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });

    const onWindowOffline = () => {
      this.#abortReason = ENGINE_ERROR_CODES.NETWORK_OFFLINE;
      controller.abort();
    };
    const hasWindowEvents =
      typeof window !== 'undefined' && typeof window.addEventListener === 'function';
    if (hasWindowEvents) {
      window.addEventListener('offline', onWindowOffline);
    }

    const startedAtIso = new Date().toISOString();
    const startedAtMs = getMonotonicTimeMs();

    const resolvedEndpoints = resolveServerEndpoints(server, baseUrl);
    const pingUrl = pingOverrides.url || resolvedEndpoints.ping;
    const downloadUrl = downloadOverrides.url || resolvedEndpoints.download;
    const uploadUrl = uploadOverrides.url || resolvedEndpoints.upload;

    const emitStageProgress = (stageName, stageProgress, extra = {}) => {
      // Overall weighted progress: Ping 15%, Download 45%, Upload 40%
      let overallProgress = 0;
      if (stageName === SPEED_TEST_STAGES.PING) {
        overallProgress = stageProgress * 0.15;
      } else if (stageName === SPEED_TEST_STAGES.DOWNLOAD) {
        overallProgress = 0.15 + stageProgress * 0.45;
      } else if (stageName === SPEED_TEST_STAGES.UPLOAD) {
        overallProgress = 0.6 + stageProgress * 0.4;
      } else if (stageName === SPEED_TEST_STAGES.COMPLETE) {
        overallProgress = 1;
      }

      onProgress?.({
        stage: stageName,
        stageProgress: Math.min(1, Math.max(0, stageProgress)),
        overallProgress: Math.min(1, Math.max(0, Number(overallProgress.toFixed(4)))),
        ...extra,
      });
    };

    try {
      // 1. HTTP Latency & Jitter Stage
      this.#setStage(SPEED_TEST_STAGES.PING, onStageChange);
      emitStageProgress(SPEED_TEST_STAGES.PING, 0);

      const pingResult = await runPingTest({
        ...this.defaultConfig.ping,
        ...pingOverrides,
        url: pingUrl,
        signal: controller.signal,
        fetchImpl,
        onSample: (sample) => {
          onLiveSample?.({ stage: SPEED_TEST_STAGES.PING, sample });
        },
        onProgress: (info) => {
          emitStageProgress(SPEED_TEST_STAGES.PING, info.progress, {
            completedSamples: info.completedSamples,
            targetSamples: info.targetSamples,
          });
        },
      });

      // 2. Multi-Stream Download Stage
      this.#setStage(SPEED_TEST_STAGES.DOWNLOAD, onStageChange);
      emitStageProgress(SPEED_TEST_STAGES.DOWNLOAD, 0);

      const downloadResult = await runDownloadTest({
        ...this.defaultConfig.download,
        ...downloadOverrides,
        url: downloadUrl,
        signal: controller.signal,
        fetchImpl,
        onSample: (sample) => {
          onLiveSample?.({ stage: SPEED_TEST_STAGES.DOWNLOAD, sample });
        },
        onProgress: (info) => {
          emitStageProgress(SPEED_TEST_STAGES.DOWNLOAD, info.progress, {
            currentMbps: info.currentMbps,
            averageMbps: info.averageMbps,
            bytesTransferred: info.bytesTransferred,
          });
        },
      });

      // 3. Multi-Stream Upload Stage
      this.#setStage(SPEED_TEST_STAGES.UPLOAD, onStageChange);
      emitStageProgress(SPEED_TEST_STAGES.UPLOAD, 0);

      const uploadResult = await runUploadTest({
        ...this.defaultConfig.upload,
        ...uploadOverrides,
        url: uploadUrl,
        signal: controller.signal,
        fetchImpl,
        xhrClass,
        preferXhr,
        onSample: (sample) => {
          onLiveSample?.({ stage: SPEED_TEST_STAGES.UPLOAD, sample });
        },
        onProgress: (info) => {
          emitStageProgress(SPEED_TEST_STAGES.UPLOAD, info.progress, {
            currentMbps: info.currentMbps,
            averageMbps: info.averageMbps,
            bytesTransferred: info.bytesTransferred,
          });
        },
      });

      const completedAtIso = new Date().toISOString();
      const durationMs = Math.max(1, Math.round(getMonotonicTimeMs() - startedAtMs));

      const finalResult = {
        downloadMbps: downloadResult.mbps,
        uploadMbps: uploadResult.mbps,
        pingMs: pingResult.averageMs,
        jitterMs: pingResult.jitterMs,
        packetLossPercent: null,
        packetLossStatus: 'unavailable',
        server,
        details: {
          ping: pingResult,
          download: downloadResult,
          upload: uploadResult,
        },
        startedAt: startedAtIso,
        completedAt: completedAtIso,
        durationMs,
      };

      this.#setStage(SPEED_TEST_STAGES.COMPLETE, onStageChange);
      emitStageProgress(SPEED_TEST_STAGES.COMPLETE, 1);
      onComplete?.(finalResult);

      return finalResult;
    } catch (error) {
      let normalizedError;

      if (this.#abortReason === ENGINE_ERROR_CODES.NETWORK_OFFLINE) {
        normalizedError = new SpeedTestError(
          ENGINE_ERROR_CODES.NETWORK_OFFLINE,
          'Network connection lost while running the speed test.'
        );
      } else if (error instanceof SpeedTestError) {
        normalizedError = error;
      } else if (controller.signal.aborted || this.#abortReason === ENGINE_ERROR_CODES.TEST_CANCELLED) {
        normalizedError = new SpeedTestError(
          ENGINE_ERROR_CODES.TEST_CANCELLED,
          'Speed test cancelled by user.'
        );
      } else {
        normalizedError = new SpeedTestError(
          ENGINE_ERROR_CODES.NETWORK_ERROR,
          error?.message || 'Speed test failed due to an unexpected network error.'
        );
      }

      if (normalizedError.code === ENGINE_ERROR_CODES.TEST_CANCELLED) {
        this.#setStage(SPEED_TEST_STAGES.CANCELLED, onStageChange);
        onCancel?.(normalizedError);
      } else {
        this.#setStage(SPEED_TEST_STAGES.ERROR, onStageChange);
        onError?.(normalizedError);
      }

      throw normalizedError;
    } finally {
      this.#isRunning = false;
      this.#activeController = null;
      this.#abortReason = null;
      externalSignal?.removeEventListener('abort', onExternalAbort);
      if (hasWindowEvents) {
        window.removeEventListener('offline', onWindowOffline);
      }
    }
  }
}
