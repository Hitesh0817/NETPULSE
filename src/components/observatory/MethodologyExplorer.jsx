import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';

const METHODOLOGY_METRICS = [
  {
    id: 'download',
    code: 'M1',
    title: 'Download Throughput',
    formula: 'Mbps = (Downloaded Bytes × 8) / (Elapsed Seconds × 1,000,000)',
    summary: 'Multi-stream HTTP binary download with ReadableStream byte accounting.',
    points: [
      'Multi-stream HTTP transfer: opens parallel GET /api/speedtest/download streams with unique cache-busting parameters and Cache-Control: no-store.',
      'Actual received bytes: reads raw chunks via response.body.getReader() (with arrayBuffer fallback) and accumulates exact chunk.byteLength.',
      'Throughput calculation: divides total bits transferred by monotonic elapsed seconds from performance.now().',
      'Live sample generation: emits periodic instantaneous and cumulative Mbps samples driving both the adaptive gauge and Chart.js graph.',
    ],
  },
  {
    id: 'upload',
    code: 'M2',
    title: 'Upload Throughput',
    formula: 'Mbps = (Server-Confirmed Received Bytes × 8) / (Elapsed Seconds × 1,000,000)',
    summary: 'Incompressible browser payloads verified by backend received-byte counts.',
    points: [
      'Browser upload: generates incompressible random binary buffers via Web Crypto in memory and streams them over parallel POST /api/speedtest/upload workers.',
      'Backend streaming & byte counting: Express drains incoming binary streams without JSON buffering or disk/MongoDB storage, enforcing upload size and duration limits.',
      'Server-confirmed received bytes: the endpoint responds with exact receivedBytes once a chunk finishes; uploadTest.js reconciles final throughput from those confirmations.',
      'Final upload throughput: rolls back unconfirmed in-flight bytes if a stream aborts or errors, and releases the shared payload buffer on exit.',
    ],
  },
  {
    id: 'latency',
    code: 'M3',
    title: 'HTTP Latency (Ping)',
    formula: 'Mean RTT = (1 / N) × Σ (t_response - t_request)',
    summary: 'Repeated uncached HTTP round-trip probes with explicit protocol disclosure.',
    points: [
      'Repeated uncached HTTP probes: dispatches sequential GET /api/speedtest/ping requests with unique sequence parameters and cache: "no-store".',
      'Request-response round-trip timing: records monotonic performance.now() deltas and discards warmup connection setup before averaging.',
      'HTTP measurement limitations: browsers cannot open raw ICMP sockets, so measurements include TCP/TLS and HTTP application-layer overhead and are explicitly labeled HTTP Latency.',
    ],
  },
  {
    id: 'jitter',
    code: 'M4',
    title: 'Jitter',
    formula: 'Jitter = (1 / (N - 1)) × Σ |RTT_i - RTT_(i-1)|',
    summary: 'Mean absolute difference between consecutive HTTP round-trip samples.',
    points: [
      'Consecutive delta math: measures step-to-step latency variation rather than simple min-max spread.',
      'Stability signal: captures transient queuing and wireless contention affecting video calls and interactive applications.',
      'Zero synthesis: requires at least two valid RTT samples; otherwise returns 0 rather than guessing.',
    ],
  },
  {
    id: 'packet-loss',
    code: 'M5',
    title: 'Packet Loss',
    formula: 'Displayed as N/A when unsupported',
    summary: 'Transparently unavailable over standard browser HTTP/TCP transfers.',
    points: [
      'Why unsupported over HTTP: TCP automatically retransmits dropped IP packets beneath the browser Fetch/XHR API, hiding true packet-drop ratios from standard HTTP JavaScript.',
      'Honest reporting: SpeedTestEngine explicitly sets packetLossPercent: null and packetLossStatus: "unavailable", causing the dashboard, history table, and CSV export to display N/A.',
    ],
  },
];

export function MethodologyExplorer() {
  const { t } = useI18n();
  const [expandedId, setExpandedId] = useState('download');

  return (
    <section
      aria-label={t('Measurement Methodology')}
      className="border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-100/50 dark:bg-[#0E1015]/50 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
            {t('MEASUREMENT METHODOLOGY')}
          </p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
            {t('How Each Metric Is Computed and Verified')}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
            {t(
              'Expand any diagnostic metric to review its exact formula, engine implementation, and honest technical boundaries.'
            )}
          </p>
        </div>

        <div className="mt-12 divide-y divide-slate-200 dark:divide-slate-800/90 border-y border-slate-200 dark:border-slate-800/90">
          {METHODOLOGY_METRICS.map((metric) => {
            const isOpen = expandedId === metric.id;
            return (
              <div key={metric.id}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`methodology-panel-${metric.id}`}
                  onClick={() => setExpandedId(isOpen ? null : metric.id)}
                  className="flex w-full items-center justify-between gap-4 py-6 text-start transition-colors hover:text-[#2563EB] dark:hover:text-[#06B6D4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
                >
                  <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-12 sm:items-baseline">
                    <span
                      dir="ltr"
                      className="font-mono text-xs font-semibold text-[#3B82F6] dark:text-[#06B6D4] sm:col-span-1"
                    >
                      {metric.code}
                    </span>
                    <span className="font-display text-lg font-semibold text-slate-900 dark:text-[#F8FAFC] sm:col-span-4">
                      {t(metric.title)}
                    </span>
                    <span className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8] sm:col-span-7">
                      {t(metric.summary)}
                    </span>
                  </div>
                  <ChevronDown
                    className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#3B82F6] dark:text-[#06B6D4]' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={`methodology-panel-${metric.id}`}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <div className="pb-8 sm:ps-[8.333%]">
                        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07080A] p-5 sm:p-6">
                          <p
                            dir={metric.id === 'packet-loss' ? undefined : 'ltr'}
                            className="font-mono text-xs font-medium break-words text-[#2563EB] dark:text-[#06B6D4]"
                          >
                            {t(metric.formula)}
                          </p>
                          <ul className="mt-4 space-y-2.5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                            {metric.points.map((point) => (
                              <li key={point} className="flex items-start gap-2.5">
                                <span
                                  aria-hidden="true"
                                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#3B82F6]"
                                />
                                <span>{t(point)}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
