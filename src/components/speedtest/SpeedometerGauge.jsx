import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Play, RotateCcw, Square } from 'lucide-react';
import { SPEED_TEST_STAGES } from '../../engine/index.js';
import { useI18n } from '../../i18n/I18nContext.jsx';
import { formatLatency, formatSpeed } from '../../utils/formatters.js';
import {
  GAUGE_START_ANGLE,
  GAUGE_SWEEP_ANGLE,
  mapRatioToNeedleAngle,
  mapSpeedToAdaptiveRatio,
  selectAdaptiveGaugeScale,
} from '../../utils/gaugeScale.js';

const CENTER = 160;
const RADIUS = 122;
const SMOOTHING_TIME_CONSTANT_MS = 85;
const SETTLE_EPSILON_MBPS = 0.02;

function polarToCartesian(cx, cy, r, angleInDegrees) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(angleInRadians),
    y: cy + r * Math.sin(angleInRadians),
  };
}

function describeArc(cx, cy, r, startAngle, endAngle) {
  const clampedEnd = Math.min(startAngle + GAUGE_SWEEP_ANGLE, Math.max(startAngle, endAngle));
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, clampedEnd);
  const largeArcFlag = clampedEnd - startAngle <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function getStageDisplayLabel(stage) {
  switch (stage) {
    case SPEED_TEST_STAGES.PING:
      return 'Measuring HTTP Latency';
    case SPEED_TEST_STAGES.DOWNLOAD:
      return 'Testing Download';
    case SPEED_TEST_STAGES.UPLOAD:
      return 'Testing Upload';
    case SPEED_TEST_STAGES.COMPLETE:
      return 'Download Result';
    case SPEED_TEST_STAGES.CANCELLED:
      return 'Test Cancelled';
    case SPEED_TEST_STAGES.ERROR:
      return 'Test Interrupted';
    default:
      return 'Ready';
  }
}

function readPrefersReducedMotion() {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(() => readPrefersReducedMotion());

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (typeof mediaQuery.addEventListener !== 'function') {
      return undefined;
    }
    const onChange = (event) => setReduced(Boolean(event.matches));
    mediaQuery.addEventListener('change', onChange);
    return () => {
      mediaQuery.removeEventListener('change', onChange);
    };
  }, []);

  return reduced;
}

const TICK_COUNT = 40;
const MINOR_TICKS = Array.from({ length: TICK_COUNT + 1 }, (_, index) => {
  const angle = GAUGE_START_ANGLE + (index / TICK_COUNT) * GAUGE_SWEEP_ANGLE;
  const isMajor = index % 5 === 0;
  const inner = polarToCartesian(CENTER, CENTER, isMajor ? RADIUS - 15 : RADIUS - 9, angle);
  const outer = polarToCartesian(CENTER, CENTER, RADIUS - 4, angle);
  return { index, isMajor, inner, outer };
});

const TRACK_PATH = describeArc(
  CENTER,
  CENTER,
  RADIUS,
  GAUGE_START_ANGLE,
  GAUGE_START_ANGLE + GAUGE_SWEEP_ANGLE
);

const GaugeStaticDial = memo(function GaugeStaticDial() {
  return (
    <>
      <defs>
        <linearGradient id="netpulseDownloadGradient" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
        <linearGradient id="netpulseUploadGradient" x1="0%" y1="100%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#06B6D4" />
          <stop offset="100%" stopColor="#38BDF8" />
        </linearGradient>
      </defs>

      {/* Outer precision bezel ring */}
      <circle
        cx={CENTER}
        cy={CENTER}
        r={RADIUS + 18}
        fill="none"
        className="stroke-slate-200 dark:stroke-slate-800/80"
        strokeWidth="1"
      />

      {/* Background gauge arc */}
      <path
        d={TRACK_PATH}
        fill="none"
        className="stroke-slate-200 dark:stroke-slate-800/90"
        strokeWidth="10"
        strokeLinecap="round"
      />

      {/* Calibrated tick marks */}
      {MINOR_TICKS.map((tick) => (
        <line
          key={tick.index}
          x1={tick.inner.x}
          y1={tick.inner.y}
          x2={tick.outer.x}
          y2={tick.outer.y}
          className={
            tick.isMajor
              ? 'stroke-slate-400 dark:stroke-slate-500'
              : 'stroke-slate-300 dark:stroke-slate-700/80'
          }
          strokeWidth={tick.isMajor ? 1.75 : 1}
          strokeLinecap="round"
        />
      ))}
    </>
  );
});

const GaugeScaleLabels = memo(function GaugeScaleLabels({ activeScale }) {
  return activeScale.labels.map((label, idx) => {
    const angle = GAUGE_START_ANGLE + (idx / (activeScale.labels.length - 1)) * GAUGE_SWEEP_ANGLE;
    const pos = polarToCartesian(CENTER, CENTER, RADIUS - 30, angle);
    return (
      <text
        key={`${activeScale.id}-${label}`}
        x={pos.x}
        y={pos.y}
        textAnchor="middle"
        dominantBaseline="middle"
        className="fill-slate-500 dark:fill-[#94A3B8] font-mono text-[9.5px] font-medium"
      >
        {label}
      </text>
    );
  });
});

export const SpeedometerGauge = memo(function SpeedometerGauge({
  speedMbps = null,
  pingMs = null,
  peakSpeedMbps = 0,
  finalDownloadMbps = null,
  finalUploadMbps = null,
  uploadByteSource = null,
  stage = SPEED_TEST_STAGES.IDLE,
  isRunning = false,
  disabled = false,
  onStartTest,
  onCancelTest,
}) {
  const { t } = useI18n();
  const isPingStage = stage === SPEED_TEST_STAGES.PING;
  const isDownloadStage = stage === SPEED_TEST_STAGES.DOWNLOAD;
  const isUploadStage = stage === SPEED_TEST_STAGES.UPLOAD;
  const isCompleteStage = stage === SPEED_TEST_STAGES.COMPLETE;
  const hasFinishedOrStopped =
    isCompleteStage ||
    stage === SPEED_TEST_STAGES.CANCELLED ||
    stage === SPEED_TEST_STAGES.ERROR;

  const isLiveThroughputStage = isRunning && (isDownloadStage || isUploadStage);

  const targetSpeedMbps = useMemo(() => {
    if (isCompleteStage) {
      if (typeof finalDownloadMbps === 'number' && Number.isFinite(finalDownloadMbps)) {
        return Math.max(0, finalDownloadMbps);
      }
      if (typeof speedMbps === 'number' && Number.isFinite(speedMbps)) {
        return Math.max(0, speedMbps);
      }
      return 0;
    }

    if (isLiveThroughputStage && typeof speedMbps === 'number' && Number.isFinite(speedMbps)) {
      return Math.max(0, speedMbps);
    }

    return 0;
  }, [finalDownloadMbps, isCompleteStage, isLiveThroughputStage, speedMbps]);

  // Smooth visual interpolation toward incoming real engine samples strictly while Download/Upload runs.
  // Never generates random values; settles directly onto the exact target sample and stops cleanly.
  const reducedMotion = usePrefersReducedMotion();
  const [interpolatedMbps, setInterpolatedMbps] = useState(0);
  const currentValueRef = useRef(0);
  const targetValueRef = useRef(0);
  const activeStageRef = useRef(stage);

  useEffect(() => {
    if (activeStageRef.current !== stage) {
      activeStageRef.current = stage;
      if (isLiveThroughputStage && targetSpeedMbps === 0) {
        currentValueRef.current = 0;
      }
    }

    targetValueRef.current = targetSpeedMbps;

    if (!isLiveThroughputStage || reducedMotion) {
      currentValueRef.current = targetSpeedMbps;
      return undefined;
    }

    if (
      typeof window === 'undefined' ||
      typeof window.requestAnimationFrame !== 'function' ||
      typeof window.cancelAnimationFrame !== 'function'
    ) {
      currentValueRef.current = targetSpeedMbps;
      return undefined;
    }

    let rafId = null;
    let lastTimestamp = null;

    const tick = (timestamp) => {
      if (lastTimestamp === null) {
        lastTimestamp = timestamp;
      }
      const dt = Math.max(1, Math.min(64, timestamp - lastTimestamp));
      lastTimestamp = timestamp;

      const current = currentValueRef.current;
      const target = targetValueRef.current;
      const diff = target - current;

      if (Math.abs(diff) <= SETTLE_EPSILON_MBPS) {
        currentValueRef.current = target;
        setInterpolatedMbps(target);
        rafId = null;
        return;
      }

      const alpha = 1 - Math.exp(-dt / SMOOTHING_TIME_CONSTANT_MS);
      const nextValue = Math.max(0, current + diff * alpha);
      currentValueRef.current = nextValue;
      setInterpolatedMbps(nextValue);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [isLiveThroughputStage, reducedMotion, stage, targetSpeedMbps]);

  const displayedSpeedMbps =
    isLiveThroughputStage && !reducedMotion ? interpolatedMbps : targetSpeedMbps;

  const observedPeak = Math.max(
    typeof peakSpeedMbps === 'number' && Number.isFinite(peakSpeedMbps) ? peakSpeedMbps : 0,
    targetSpeedMbps,
    displayedSpeedMbps
  );
  const activeScale = useMemo(() => selectAdaptiveGaugeScale(observedPeak), [observedPeak]);

  const ratio = mapSpeedToAdaptiveRatio(displayedSpeedMbps, activeScale.stops);
  const needleAngle = mapRatioToNeedleAngle(ratio);
  const activeSweep = ratio * GAUGE_SWEEP_ANGLE;

  const activePath =
    activeSweep > 0.5
      ? describeArc(CENTER, CENTER, RADIUS, GAUGE_START_ANGLE, GAUGE_START_ANGLE + activeSweep)
      : '';

  const stageLabel = t(getStageDisplayLabel(stage));
  const primaryValue = isPingStage
    ? typeof pingMs === 'number'
      ? formatLatency(pingMs)
      : '—'
    : formatSpeed(displayedSpeedMbps);
  const primaryUnit = isPingStage ? t('ms HTTP RTT') : 'Mbps';

  const gradientId = isUploadStage ? 'netpulseUploadGradient' : 'netpulseDownloadGradient';
  const needleColorClass = isUploadStage ? 'fill-[#06B6D4]' : 'fill-[#3B82F6] dark:fill-[#60A5FA]';

  return (
    <div className="relative mx-auto flex w-full max-w-[300px] sm:max-w-[380px] flex-col items-center">
      <div className="relative aspect-square w-full">
        <svg
          viewBox="0 0 320 320"
          className="h-full w-full overflow-visible"
          role="img"
          aria-label={t('Speedometer reading {value} {unit}, status {status}', {
            value: primaryValue,
            unit: primaryUnit,
            status: stageLabel,
          })}
          data-scale-max={activeScale.maxMbps}
          data-animating={isLiveThroughputStage ? 'true' : 'false'}
        >
          <GaugeStaticDial />

          {/* Active measured throughput arc */}
          {activePath && (
            <path
              data-testid="gauge-active-arc"
              d={activePath}
              fill="none"
              stroke={`url(#${gradientId})`}
              strokeWidth="10"
              strokeLinecap="round"
            />
          )}

          {/* Adaptive scale labels around inner dial */}
          <GaugeScaleLabels activeScale={activeScale} />

          {/* Precision pivoting speedometer needle */}
          <g
            data-testid="gauge-needle"
            data-needle-angle={needleAngle.toFixed(2)}
            style={{
              transform: `rotate(${needleAngle.toFixed(2)}deg)`,
              transformOrigin: `${CENTER}px ${CENTER}px`,
            }}
          >
            {/* Tapered needle pointer stopping outside the digital center readout */}
            <polygon
              points={`${CENTER - 2.6},${CENTER - 68} ${CENTER},${CENTER - RADIUS + 12} ${CENTER + 2.6},${CENTER - 68}`}
              className={needleColorClass}
            />
            {/* Perimeter arc tip indicator */}
            <circle
              cx={CENTER}
              cy={CENTER - RADIUS}
              r="5"
              className={
                isUploadStage
                  ? 'fill-[#06B6D4] stroke-white dark:stroke-[#080B12]'
                  : 'fill-[#3B82F6] dark:fill-[#06B6D4] stroke-white dark:stroke-[#080B12]'
              }
              strokeWidth="2"
            />
          </g>
        </svg>

        {/* Center digital telemetry readout */}
        <div
          aria-live="polite"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pt-3"
        >
          <span
            data-testid="gauge-stage-label"
            className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]"
          >
            {stageLabel}
          </span>
          <span
            data-testid="gauge-readout"
            dir="ltr"
            className="mt-1 font-mono text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900 dark:text-[#F8FAFC] tabular-nums"
          >
            {primaryValue}
          </span>
          <span
            data-testid="gauge-unit"
            dir="ltr"
            className="mt-1 font-mono text-xs font-medium text-slate-500 dark:text-[#94A3B8]"
          >
            {primaryUnit}
          </span>
          {isUploadStage && uploadByteSource === 'server-confirmed' && (
            <span className="mt-1 text-[11px] font-medium text-[#06B6D4]">
              {t('Server-confirmed bytes')}
            </span>
          )}
        </div>
      </div>

      {/* Final Download & Upload Summary when Complete */}
      {isCompleteStage &&
        typeof finalDownloadMbps === 'number' &&
        typeof finalUploadMbps === 'number' && (
          <div
            data-testid="gauge-final-summary"
            className="-mt-4 mb-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 font-mono text-xs tabular-nums"
          >
            <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <ArrowDown className="h-3.5 w-3.5 text-[#3B82F6]" aria-hidden="true" />
              <span className="text-slate-500 dark:text-[#94A3B8]">{t('Down')}</span>
              <strong dir="ltr" className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                {formatSpeed(finalDownloadMbps)} Mbps
              </strong>
            </div>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              ·
            </span>
            <div className="flex items-center gap-1.5 text-slate-700 dark:text-slate-300">
              <ArrowUp className="h-3.5 w-3.5 text-[#06B6D4]" aria-hidden="true" />
              <span className="text-slate-500 dark:text-[#94A3B8]">{t('Up')}</span>
              <strong dir="ltr" className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
                {formatSpeed(finalUploadMbps)} Mbps
              </strong>
            </div>
          </div>
        )}

      {/* Primary Start / Cancel / Retest Controls */}
      <div className={`${isCompleteStage ? 'mt-0' : '-mt-6'} z-10 flex items-center gap-3`}>
        {isRunning ? (
          <button
            type="button"
            onClick={onCancelTest}
            className="inline-flex min-h-[44px] min-w-[172px] items-center justify-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#080B12] px-7 py-3 text-sm font-semibold text-slate-900 dark:text-[#F8FAFC] hover:border-red-500/70 hover:text-red-600 dark:hover:text-red-400 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] whitespace-nowrap"
          >
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            {t('Cancel Test')}
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartTest}
            disabled={disabled}
            className="inline-flex min-h-[44px] min-w-[172px] items-center justify-center gap-2.5 rounded-xl bg-[#3B82F6] px-7 py-3 text-sm font-semibold text-white shadow-lg shadow-[#3B82F6]/20 hover:bg-blue-500 active:scale-[0.98] disabled:opacity-60 disabled:cursor-not-allowed transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] whitespace-nowrap"
          >
            {hasFinishedOrStopped ? (
              <>
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                {t('Retest')}
              </>
            ) : (
              <>
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                {t('Start Test')}
              </>
            )}
          </button>
        )}
      </div>
    </div>
  );
});
