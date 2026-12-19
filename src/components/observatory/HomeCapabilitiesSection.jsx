import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { ArrowDownToLine, ArrowUpFromLine, Activity, Waves, Database } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';

const CAPABILITIES = [
  {
    id: 'download',
    index: '01',
    title: 'Download Throughput',
    subtitle: 'Parallel Uncached HTTP Streams',
    icon: ArrowDownToLine,
    description:
      'Opens multiple concurrent HTTP GET streams against the test server, reads raw ReadableStream chunks as they arrive, and computes live and final throughput strictly from actual received bytes and elapsed monotonic time.',
    detailPoints: [
      'Cache-Control: no-store prevents browser or proxy caching.',
      'Parallel streams saturate modern broadband links without synthetic multipliers.',
      'Time and byte safety caps keep transfers bounded and abortable.',
    ],
  },
  {
    id: 'upload',
    index: '02',
    title: 'Upload Throughput',
    subtitle: 'Server-Confirmed Received Bytes',
    icon: ArrowUpFromLine,
    description:
      'Allocates incompressible random binary buffers in browser memory, transmits them over parallel HTTP POST streams, and bases confirmed upload throughput on the exact receivedBytes reported back by the Express backend.',
    detailPoints: [
      'Server drains incoming streams directly in memory and discards test payloads.',
      'No uploaded test payloads are written to disk or MongoDB.',
      'Rolls back unconfirmed in-flight bytes if a stream aborts or fails.',
    ],
  },
  {
    id: 'latency',
    index: '03',
    title: 'HTTP Latency',
    subtitle: 'Repeated Round-Trip Timing',
    icon: Activity,
    description:
      'Dispatches sequential lightweight, cache-busted HTTP GET probes to measure real browser-to-server round-trip time in milliseconds, explicitly labeled as HTTP latency rather than raw ICMP ping.',
    detailPoints: [
      'Excludes initial warmup handshake overhead from final RTT averaging.',
      'Uses high-resolution performance.now() deltas for each probe.',
      'Clearly discloses HTTP/TCP overhead compared to OS ICMP utilities.',
    ],
  },
  {
    id: 'jitter',
    index: '04',
    title: 'Jitter',
    subtitle: 'Consecutive RTT Variation',
    icon: Waves,
    description:
      'Quantifies connection stability by computing the mean absolute difference between consecutive HTTP round-trip samples — surfacing micro-fluctuations that affect calls, streaming, and interactive sessions.',
    detailPoints: [
      'Formula: Jitter = (1 / (N - 1)) × Σ |RTT_i - RTT_(i-1)|.',
      'Requires real sequential samples rather than fabricated ranges.',
      'Plotted live on the latency telemetry chart during execution.',
    ],
  },
  {
    id: 'history',
    index: '05',
    title: 'Test History',
    subtitle: 'Stored Records & Trend Analytics',
    icon: Database,
    description:
      'Automatically saves completed speed tests to MongoDB when configured (or clearly labeled temporary browser guest storage), unlocking paginated records, longitudinal charts, trend analysis, and RFC-4180 CSV exports.',
    detailPoints: [
      'Idempotent testId guards prevent duplicate database entries.',
      'Cancelled and failed runs are never written to history.',
      'Analytics compute averages, peaks, and trends strictly from real stored runs.',
    ],
  },
];

function CapabilityVisual({ id }) {
  const prefersReducedMotion = useReducedMotion();

  if (id === 'download') {
    return (
      <svg viewBox="0 0 360 150" className="h-36 w-full" aria-hidden="true">
        {[24, 58, 92, 126].map((y, idx) => (
          <g key={y}>
            <line
              x1="24"
              y1={y}
              x2="336"
              y2={y}
              className="stroke-slate-200 dark:stroke-slate-800"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <motion.line
              x1="24"
              y1={y}
              x2="336"
              y2={y}
              stroke="#3B82F6"
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="64 260"
              initial={{ strokeDashoffset: prefersReducedMotion ? 120 : 320 }}
              animate={prefersReducedMotion ? { strokeDashoffset: 120 } : { strokeDashoffset: 0 }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : {
                      duration: 1.6 + idx * 0.2,
                      repeat: Infinity,
                      ease: 'linear',
                    }
              }
            />
            <circle cx="24" cy={y} r="3.5" className="fill-[#06B6D4]" />
            <circle cx="336" cy={y} r="3.5" className="fill-[#3B82F6]" />
          </g>
        ))}
      </svg>
    );
  }

  if (id === 'upload') {
    return (
      <svg viewBox="0 0 360 150" className="h-36 w-full" aria-hidden="true">
        <rect
          x="22"
          y="46"
          width="84"
          height="58"
          rx="10"
          className="fill-slate-100 dark:fill-[#07080A] stroke-slate-300 dark:stroke-slate-700"
          strokeWidth="1.5"
        />
        <text
          x="64"
          y="79"
          textAnchor="middle"
          className="fill-slate-700 dark:fill-slate-300 font-mono text-[10px]"
        >
          BROWSER
        </text>
        <rect
          x="254"
          y="46"
          width="84"
          height="58"
          rx="10"
          className="fill-slate-100 dark:fill-[#07080A] stroke-[#06B6D4]/70"
          strokeWidth="1.5"
        />
        <text
          x="296"
          y="79"
          textAnchor="middle"
          className="fill-[#06B6D4] font-mono text-[10px]"
        >
          NODE ACK
        </text>
        <motion.path
          d="M 110 64 Q 180 34 250 64"
          fill="none"
          stroke="#06B6D4"
          strokeWidth="2.5"
          strokeDasharray="10 8"
          initial={{ strokeDashoffset: prefersReducedMotion ? 0 : 72 }}
          animate={{ strokeDashoffset: 0 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 1.8, repeat: Infinity, ease: 'linear' }
          }
        />
        <motion.path
          d="M 250 88 Q 180 118 110 88"
          fill="none"
          stroke="#3B82F6"
          strokeWidth="2"
          strokeDasharray="6 8"
          initial={{ strokeDashoffset: prefersReducedMotion ? 0 : 56 }}
          animate={{ strokeDashoffset: 0 }}
          transition={
            prefersReducedMotion
              ? { duration: 0 }
              : { duration: 2.1, repeat: Infinity, ease: 'linear' }
          }
        />
      </svg>
    );
  }

  if (id === 'latency') {
    return (
      <svg viewBox="0 0 360 150" className="h-36 w-full" aria-hidden="true">
        <line
          x1="24"
          y1="75"
          x2="336"
          y2="75"
          className="stroke-slate-200 dark:stroke-slate-800"
          strokeWidth="1.5"
        />
        <motion.path
          d="M 24 75 L 88 75 L 106 34 L 128 114 L 146 75 L 210 75 L 228 42 L 248 106 L 266 75 L 336 75"
          fill="none"
          stroke="#3B82F6"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: prefersReducedMotion ? 1 : 0.25 }}
          animate={{ pathLength: 1 }}
          transition={
            prefersReducedMotion ? { duration: 0 } : { duration: 1.4, ease: [0.16, 1, 0.3, 1] }
          }
        />
        <circle cx="106" cy="34" r="4" className="fill-[#06B6D4]" />
        <circle cx="228" cy="42" r="4" className="fill-[#06B6D4]" />
      </svg>
    );
  }

  if (id === 'jitter') {
    return (
      <svg viewBox="0 0 360 150" className="h-36 w-full" aria-hidden="true">
        {[
          { x: 48, h: 48 },
          { x: 98, h: 72 },
          { x: 148, h: 54 },
          { x: 198, h: 86 },
          { x: 248, h: 62 },
          { x: 298, h: 76 },
        ].map((bar, idx) => (
          <g key={bar.x}>
            <line
              x1={bar.x}
              y1="125"
              x2={bar.x}
              y2={125 - bar.h}
              stroke={idx % 2 === 0 ? '#3B82F6' : '#06B6D4'}
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle cx={bar.x} cy={125 - bar.h} r="3.5" className="fill-[#F8FAFC] stroke-[#3B82F6]" strokeWidth="1.5" />
          </g>
        ))}
        <path
          d="M 48 77 L 98 53 L 148 71 L 198 39 L 248 63 L 298 49"
          fill="none"
          className="stroke-slate-400 dark:stroke-slate-500"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 360 150" className="h-36 w-full" aria-hidden="true">
      {[34, 74, 114].map((y, idx) => (
        <g key={y}>
          <rect
            x="28"
            y={y - 12}
            width="304"
            height="24"
            rx="6"
            className="fill-slate-100 dark:fill-[#07080A] stroke-slate-200 dark:stroke-slate-800"
            strokeWidth="1.2"
          />
          <rect
            x="40"
            y={y - 3}
            width={120 + idx * 45}
            height="6"
            rx="3"
            fill={idx === 0 ? '#3B82F6' : idx === 1 ? '#06B6D4' : '#2563EB'}
          />
        </g>
      ))}
    </svg>
  );
}

export function HomeCapabilitiesSection() {
  const { t } = useI18n();
  const [activeId, setActiveId] = useState(CAPABILITIES[0].id);
  const activeCapability = CAPABILITIES.find((item) => item.id === activeId) || CAPABILITIES[0];

  return (
    <section
      aria-label={t('Performance Capabilities')}
      className="border-t border-slate-200/80 dark:border-slate-800/80 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
            {t('PERFORMANCE CAPABILITIES')}
          </p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
            {t('Five Instruments. Zero Fabricated Telemetry.')}
          </h2>
        </div>

        {/* Asymmetric 12-Column Editorial Layout */}
        <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left Rail: Selectable Editorial Index */}
          <div
            role="tablist"
            aria-label={t('Measurement capability index')}
            className="lg:col-span-5 divide-y divide-slate-200/80 dark:divide-slate-800/80 border-y border-slate-200/80 dark:border-slate-800/80"
          >
            {CAPABILITIES.map((item) => {
              const Icon = item.icon;
              const isSelected = item.id === activeCapability.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`capability-panel-${item.id}`}
                  id={`capability-tab-${item.id}`}
                  onClick={() => setActiveId(item.id)}
                  onMouseEnter={() => setActiveId(item.id)}
                  className={`flex w-full items-center justify-between gap-4 py-4 px-3 text-start transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                    isSelected
                      ? 'bg-[#3B82F6]/8 text-slate-900 dark:text-[#F8FAFC]'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  <div className="flex items-center gap-4 min-w-0">
                    <span
                      dir="ltr"
                      className={`font-mono text-xs ${
                        isSelected
                          ? 'text-[#3B82F6] dark:text-[#06B6D4] font-semibold'
                          : 'text-slate-400 dark:text-slate-600'
                      }`}
                    >
                      {item.index}
                    </span>
                    <div className="min-w-0">
                      <p className="font-display text-base font-semibold truncate">{t(item.title)}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-500 truncate">
                        {t(item.subtitle)}
                      </p>
                    </div>
                  </div>
                  <Icon
                    className={`h-4 w-4 shrink-0 transition-colors ${
                      isSelected
                        ? 'text-[#3B82F6] dark:text-[#06B6D4]'
                        : 'text-slate-400 dark:text-slate-600'
                    }`}
                    aria-hidden="true"
                  />
                </button>
              );
            })}
          </div>

          {/* Right Stage: Active Capability Technical Lens */}
          <div className="lg:col-span-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeCapability.id}
                role="tabpanel"
                id={`capability-panel-${activeCapability.id}`}
                aria-labelledby={`capability-tab-${activeCapability.id}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E1015] p-6 sm:p-8"
              >
                <div className="flex items-baseline justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800/80 pb-4">
                  <div>
                    <p className="font-mono text-xs text-[#2563EB] dark:text-[#06B6D4]">
                      {activeCapability.index} · {t(activeCapability.subtitle)}
                    </p>
                    <h3 className="mt-1.5 font-display text-2xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                      {t(activeCapability.title)}
                    </h3>
                  </div>
                </div>

                {/* Bespoke Conceptual SVG Schematic */}
                <div className="my-6 rounded-xl border border-slate-200/70 dark:border-slate-800/70 bg-slate-50/70 dark:bg-[#07080A] px-4 py-3">
                  <CapabilityVisual id={activeCapability.id} />
                </div>

                <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                  {t(activeCapability.description)}
                </p>

                <ul className="mt-5 space-y-2 border-t border-slate-200/80 dark:border-slate-800/80 pt-5 text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8]">
                  {activeCapability.detailPoints.map((point) => (
                    <li key={point} className="flex items-start gap-2.5">
                      <span
                        aria-hidden="true"
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#06B6D4]"
                      />
                      <span>{t(point)}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
