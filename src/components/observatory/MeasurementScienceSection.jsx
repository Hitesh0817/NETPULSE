import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useI18n } from '../../i18n/I18nContext.jsx';

const SCIENCE_TOPICS = [
  {
    id: 'bytes',
    label: 'Actual Transferred Bytes',
    formulaHighlight: 'Transferred Bytes × 8',
    explanation:
      'Network bandwidth is measured in bits per second while HTTP payloads transfer in bytes (8 bits per byte). Counting actual received ReadableStream chunks and backend-confirmed upload bytes ensures compression or partial transfers cannot inflate speeds.',
  },
  {
    id: 'time',
    label: 'Elapsed Monotonic Time',
    formulaHighlight: 'Elapsed Seconds',
    explanation:
      'Wall-clock timestamps (Date.now()) can jump during NTP clock adjustments. NETPULSE uses monotonic performance.now() intervals to measure exact elapsed transfer windows down to sub-millisecond precision.',
  },
  {
    id: 'streams',
    label: 'Multi-Stream Concurrency',
    formulaHighlight: 'Parallel HTTP Streams',
    explanation:
      'A single TCP connection can be limited by slow-start ramp-up and per-flow window scaling on high-bandwidth links. Opening multiple concurrent download streams measures aggregate available capacity accurately.',
  },
  {
    id: 'http-vs-icmp',
    label: 'HTTP Latency vs ICMP Ping',
    formulaHighlight: 'Application-Layer RTT',
    explanation:
      'Web browsers cannot emit raw ICMP echo packets. NETPULSE measures HTTP round-trip time over TCP/TLS, which includes HTTP request-response processing and therefore reflects real web responsiveness rather than raw kernel ICMP ping.',
  },
  {
    id: 'conditions',
    label: 'Real-World Measurement Conditions',
    formulaHighlight: 'Path & Host Factors',
    explanation:
      'Wi-Fi interference, background downloads, VPN encryption, browser CPU load, routing distance to the configured server, and ISP congestion all influence observed throughput and latency.',
  },
];

export function MeasurementScienceSection() {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState(SCIENCE_TOPICS[0].id);
  const activeTopic = SCIENCE_TOPICS.find((tItem) => tItem.id === selectedId) || SCIENCE_TOPICS[0];

  return (
    <section
      aria-label={t('Measurement Science')}
      className="border-t border-slate-200/80 dark:border-slate-800/80 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
          {/* Left Editorial Statement & Core Mathematical Equation */}
          <div className="lg:col-span-6">
            <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
              {t('MEASUREMENT SCIENCE')}
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
              {t('Deterministic Math Behind Every Reading')}
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
              {t(
                'This page explains the underlying telemetry model without running a background speed test. Actual measurements execute only when you start a test on the Speed Test dashboard.'
              )}
            </p>

            {/* Mathematical Monograph Display */}
            <div className="mt-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1015] p-6 sm:p-8">
              <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-500">
                {t('Core Throughput Equation')}
              </p>
              <div className="mt-4 overflow-x-auto pb-1" dir="ltr">
                <p className="font-mono text-base sm:text-lg font-semibold leading-relaxed text-slate-900 dark:text-[#F8FAFC] whitespace-nowrap">
                  <span className="text-[#3B82F6]">Mbps</span> = (
                  <span className="text-[#06B6D4]">{t('Transferred Bytes')} × 8</span>) /{' '}
                  <span className="text-slate-900 dark:text-slate-200">{t('Elapsed Seconds')}</span> /{' '}
                  <span className="text-slate-500 dark:text-[#94A3B8]">1,000,000</span>
                </p>
              </div>
              <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-[#94A3B8]">
                {t(
                  'Decimal megabits (10⁶ bits/sec) matching standard telecommunications and network engineering throughput conventions.'
                )}
              </p>
            </div>
          </div>

          {/* Right Interactive Concept Selector */}
          <div className="lg:col-span-6 flex flex-col justify-between">
            <div
              role="tablist"
              aria-label={t('Measurement science factors')}
              className="flex flex-wrap gap-2"
            >
              {SCIENCE_TOPICS.map((topic) => {
                const isSelected = topic.id === activeTopic.id;
                return (
                  <button
                    key={topic.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    aria-controls={`science-panel-${topic.id}`}
                    id={`science-tab-${topic.id}`}
                    onClick={() => setSelectedId(topic.id)}
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg border px-3.5 py-2 text-start text-xs font-medium transition-colors whitespace-normal sm:whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                      isSelected
                        ? 'border-[#3B82F6] bg-[#3B82F6]/12 text-slate-900 dark:text-[#F8FAFC]'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1015] text-slate-600 dark:text-[#94A3B8] hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    {t(topic.label)}
                  </button>
                );
              })}
            </div>

            <div className="mt-6 flex-1">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTopic.id}
                  role="tabpanel"
                  id={`science-panel-${activeTopic.id}`}
                  aria-labelledby={`science-tab-${activeTopic.id}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="h-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0E1015] p-6 sm:p-8"
                >
                  <p className="font-mono text-xs text-[#2563EB] dark:text-[#06B6D4]">
                    {t(activeTopic.formulaHighlight)}
                  </p>
                  <h3 className="mt-2 font-display text-xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {t(activeTopic.label)}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    {t(activeTopic.explanation)}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
