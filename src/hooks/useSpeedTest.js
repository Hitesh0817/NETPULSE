import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SpeedTestEngine,
  SPEED_TEST_STAGES,
  ENGINE_ERROR_CODES,
} from '../engine/index.js';

const MAX_SERIES_POINTS = 60;

const INITIAL_METRICS = {
  downloadMbps: null,
  uploadMbps: null,
  pingMs: null,
  jitterMs: null,
  packetLossPercent: null,
  packetLossStatus: 'unavailable',
  downloadPeakMbps: null,
  uploadPeakMbps: null,
  uploadByteSource: null,
};

const INITIAL_SERIES = {
  download: [],
  upload: [],
  latency: [],
};

function appendBoundedPoint(prevList, point) {
  if (prevList.length >= MAX_SERIES_POINTS) {
    return [...prevList.slice(prevList.length - MAX_SERIES_POINTS + 1), point];
  }
  return [...prevList, point];
}

export function useSpeedTest(options = {}) {
  const engineRef = useRef(null);
  const startedAtRef = useRef(null);
  const onTestCompleteRef = useRef(null);

  useEffect(() => {
    onTestCompleteRef.current =
      typeof options?.onTestComplete === 'function' ? options.onTestComplete : null;
  }, [options?.onTestComplete]);

  const getEngine = useCallback(() => {
    if (engineRef.current === null) {
      engineRef.current = new SpeedTestEngine();
    }
    return engineRef.current;
  }, []);

  const [stage, setStage] = useState(SPEED_TEST_STAGES.IDLE);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState({ overallPercent: 0, stagePercent: 0 });
  const [startedAtMs, setStartedAtMs] = useState(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [liveGaugeMbps, setLiveGaugeMbps] = useState(null);
  const [metrics, setMetrics] = useState(INITIAL_METRICS);
  const [chartSeries, setChartSeries] = useState(INITIAL_SERIES);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [activeServer, setActiveServer] = useState(null);

  const settleElapsedTimer = useCallback((finalDurationMs = null) => {
    if (typeof finalDurationMs === 'number' && Number.isFinite(finalDurationMs)) {
      setElapsedMs(Math.max(0, Math.round(finalDurationMs)));
      return;
    }
    if (startedAtRef.current !== null) {
      const current = typeof performance !== 'undefined' ? performance.now() : Date.now();
      setElapsedMs(Math.max(0, Math.round(current - startedAtRef.current)));
    }
  }, []);

  const beginElapsedTimer = useCallback(() => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    startedAtRef.current = now;
    setStartedAtMs(now);
    setElapsedMs(0);
  }, []);

  const startTest = useCallback(
    async ({ server = null, engineOptions = {} } = {}) => {
      const engine = getEngine();
      if (engine.isRunning) {
        return null;
      }

      setIsRunning(true);
      setStage(SPEED_TEST_STAGES.PING);
      setProgress({ overallPercent: 0, stagePercent: 0 });
      setLiveGaugeMbps(null);
      setMetrics(INITIAL_METRICS);
      setChartSeries(INITIAL_SERIES);
      setResult(null);
      setError(null);
      setActiveServer(server);
      beginElapsedTimer();

      try {
        const finalResult = await engine.run({
          server,
          ...engineOptions,
          onStageChange: (nextStage) => {
            setStage(nextStage);
            if (nextStage === SPEED_TEST_STAGES.DOWNLOAD || nextStage === SPEED_TEST_STAGES.UPLOAD) {
              setLiveGaugeMbps(0);
            }
          },
          onProgress: (info) => {
            const nextOverall = Math.round((info.overallProgress || 0) * 100);
            const nextStage = Math.round((info.stageProgress || 0) * 100);
            setProgress((prev) =>
              prev.overallPercent === nextOverall && prev.stagePercent === nextStage
                ? prev
                : { overallPercent: nextOverall, stagePercent: nextStage }
            );
          },
          onLiveSample: ({ stage: sampleStage, sample }) => {
            if (sampleStage === SPEED_TEST_STAGES.PING) {
              setMetrics((prev) => ({
                ...prev,
                pingMs: sample.averageMs,
                jitterMs: sample.jitterMs,
              }));
              setChartSeries((prev) => ({
                ...prev,
                latency: appendBoundedPoint(prev.latency, {
                  label: `#${sample.sequence}`,
                  value: sample.rttMs,
                }),
              }));
            } else if (sampleStage === SPEED_TEST_STAGES.DOWNLOAD) {
              setLiveGaugeMbps(sample.instantMbps);
              setMetrics((prev) => ({
                ...prev,
                downloadMbps: sample.averageMbps,
                downloadPeakMbps:
                  prev.downloadPeakMbps === null
                    ? sample.instantMbps
                    : Math.max(prev.downloadPeakMbps, sample.instantMbps),
              }));
              setChartSeries((prev) => ({
                ...prev,
                download: appendBoundedPoint(prev.download, {
                  label: `${(sample.elapsedMs / 1000).toFixed(1)}s`,
                  value: sample.instantMbps,
                }),
              }));
            } else if (sampleStage === SPEED_TEST_STAGES.UPLOAD) {
              setLiveGaugeMbps(sample.instantMbps);
              setMetrics((prev) => ({
                ...prev,
                uploadMbps: sample.averageMbps,
                uploadPeakMbps:
                  prev.uploadPeakMbps === null
                    ? sample.instantMbps
                    : Math.max(prev.uploadPeakMbps, sample.instantMbps),
              }));
              setChartSeries((prev) => ({
                ...prev,
                upload: appendBoundedPoint(prev.upload, {
                  label: `${(sample.elapsedMs / 1000).toFixed(1)}s`,
                  value: sample.instantMbps,
                }),
              }));
            }
          },
        });

        const testId =
          typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function'
            ? globalThis.crypto.randomUUID()
            : `test-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

        const completedWithId = {
          ...finalResult,
          testId,
        };

        settleElapsedTimer(completedWithId.durationMs);
        setLiveGaugeMbps(completedWithId.downloadMbps);
        setMetrics({
          downloadMbps: completedWithId.downloadMbps,
          uploadMbps: completedWithId.uploadMbps,
          pingMs: completedWithId.pingMs,
          jitterMs: completedWithId.jitterMs,
          packetLossPercent: completedWithId.packetLossPercent,
          packetLossStatus: completedWithId.packetLossStatus,
          downloadPeakMbps: completedWithId.details?.download?.peakMbps ?? completedWithId.downloadMbps,
          uploadPeakMbps: completedWithId.details?.upload?.peakMbps ?? completedWithId.uploadMbps,
          uploadByteSource: completedWithId.details?.upload?.byteSource ?? null,
        });
        setProgress({ overallPercent: 100, stagePercent: 100 });
        setResult(completedWithId);
        setStage(SPEED_TEST_STAGES.COMPLETE);
        onTestCompleteRef.current?.(completedWithId);
        return completedWithId;
      } catch (err) {
        settleElapsedTimer();
        if (err?.code === ENGINE_ERROR_CODES.TEST_CANCELLED) {
          setStage(SPEED_TEST_STAGES.CANCELLED);
          setLiveGaugeMbps(null);
          setError(null);
        } else {
          setStage(SPEED_TEST_STAGES.ERROR);
          setLiveGaugeMbps(null);
          setError({
            code: err?.code || ENGINE_ERROR_CODES.NETWORK_ERROR,
            message: err?.message || 'Speed test failed due to a network error.',
          });
        }
        return null;
      } finally {
        setIsRunning(false);
      }
    },
    [beginElapsedTimer, getEngine, settleElapsedTimer]
  );

  const cancelTest = useCallback(() => {
    settleElapsedTimer();
    return engineRef.current ? engineRef.current.cancel() : false;
  }, [settleElapsedTimer]);

  useEffect(() => {
    return () => {
      engineRef.current?.cancel();
    };
  }, []);

  return {
    stage,
    isRunning,
    progress,
    startedAtMs,
    elapsedMs,
    liveGaugeMbps,
    metrics,
    chartSeries,
    result,
    error,
    activeServer,
    startTest,
    cancelTest,
  };
}
