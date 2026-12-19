import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Globe,
  Layout,
  Cpu,
  Server,
  Gauge,
  FileCheck2,
  Route,
  Database,
} from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';

const MEASUREMENT_PIPELINE = [
  {
    id: 'arch-browser',
    pipeline: 'measurement',
    name: 'Browser',
    role: 'Network Execution Runtime',
    icon: Globe,
    responsibility:
      'Executes real HTTP requests, manages ReadableStream download chunks, transmits incompressible binary buffers, and supplies high-resolution performance.now() timestamps.',
    technologies: ['Fetch API', 'ReadableStream', 'XMLHttpRequest', 'Web Crypto API', 'AbortController'],
    dataFlow:
      'Sends cache-busted probes and upload buffers to the Express test server while streaming binary download chunks back into memory.',
  },
  {
    id: 'arch-frontend',
    pipeline: 'measurement',
    name: 'NETPULSE React Frontend',
    role: 'Live Telemetry Interface',
    icon: Layout,
    responsibility:
      'Renders the interactive dashboard, live adaptive SVG speedometer, Chart.js real-time telemetry graphs, server selector, and History/Analytics views.',
    technologies: ['React 19', 'Vite', 'Tailwind CSS v4', 'Framer Motion', 'Chart.js'],
    dataFlow:
      'Subscribes to SpeedTestEngine lifecycle callbacks via useSpeedTest.js and forwards completed runs to useTestHistory.js.',
  },
  {
    id: 'arch-engine',
    pipeline: 'measurement',
    name: 'SpeedTestEngine',
    role: 'Decoupled Measurement Core',
    icon: Cpu,
    responsibility:
      'Orchestrates Ping (HTTP) + Jitter, multi-stream Download, and multi-stream Upload completely outside React components with strict concurrency locking and AbortController cancellation.',
    technologies: ['Pure ES6+ Modules', 'pingTest.js', 'downloadTest.js', 'uploadTest.js', 'metrics.js'],
    dataFlow:
      'Converts actual transferred bytes and monotonic elapsed time into live instant/average Mbps samples and structured final diagnostic payloads.',
  },
  {
    id: 'arch-server',
    pipeline: 'measurement',
    name: 'Express Test Server',
    role: 'Binary Streaming & Discarding Node',
    icon: Server,
    responsibility:
      'Serves uncached binary download streams from a reusable 64 KB buffer, counts and immediately discards incoming upload streams without storing payloads, and exposes /api/speedtest/servers.',
    technologies: ['Node.js', 'Express.js', 'Helmet', 'CORS', 'express-rate-limit'],
    dataFlow:
      'Mounted ahead of express.json() so raw binary upload streams never buffer unnecessarily into application JSON memory, returning exact receivedBytes.',
  },
  {
    id: 'arch-results',
    pipeline: 'measurement',
    name: 'Measured Results',
    role: 'Verified Diagnostic Output',
    icon: Gauge,
    responsibility:
      'Presents final Download Mbps, server-confirmed Upload Mbps, HTTP latency, jitter, peak values, and honest N/A packet loss once all stages complete.',
    technologies: ['SpeedometerGauge', 'MetricCard', 'TestProgressPanel', 'LiveChartStage'],
    dataFlow:
      'Retained immediately on the dashboard with copy-to-clipboard support and handed off to the separate persistence layer strictly on successful completion.',
  },
];

const PERSISTENCE_PIPELINE = [
  {
    id: 'persist-completed',
    pipeline: 'persistence',
    name: 'Completed Test Results',
    role: 'Validated Summary Payload',
    icon: FileCheck2,
    responsibility:
      'Packages only successfully completed runs with a unique testId to prevent duplicate submissions. Cancelled and failed runs are excluded.',
    technologies: ['useTestHistory.js', 'resultsApi.js', 'buildResultSubmissionPayload'],
    dataFlow:
      'Triggered once per completed run after SpeedTestEngine resolves, carrying summary metrics rather than raw test payloads.',
  },
  {
    id: 'persist-api',
    pipeline: 'persistence',
    name: 'Results API',
    role: 'Validated CRUD & History Contract',
    icon: Route,
    responsibility:
      'Handles POST /api/results, paginated GET /api/results, GET/DELETE /api/results/:id, and confirmed DELETE /api/results with strict schema, ObjectId, and NoSQL operator validation.',
    technologies: ['resultsRoutes.js', 'resultsController.js', 'resultValidator.js'],
    dataFlow:
      'Returns 201/200 when MongoDB is connected, or 503 DATABASE_UNAVAILABLE with persistent: false when MongoDB is unconfigured or offline.',
  },
  {
    id: 'persist-storage',
    pipeline: 'persistence',
    name: 'MongoDB / Temporary Guest Storage',
    role: 'History Storage Layer (Not Measurement)',
    icon: Database,
    responsibility:
      'MongoDB persists completed test records via Mongoose when MONGODB_URI is configured. When unavailable, the browser keeps results strictly in temporary sessionStorage with explicit guest-mode labeling.',
    technologies: ['MongoDB', 'Mongoose', 'SpeedTestResult Model', 'sessionStorage Fallback'],
    dataFlow:
      'Supplies historical records for paginated tables, longitudinal Chart.js graphs, trend analytics, and RFC-4180 CSV export.',
  },
];

const ALL_COMPONENTS = [...MEASUREMENT_PIPELINE, ...PERSISTENCE_PIPELINE];

export function ArchitectureExhibition() {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState(MEASUREMENT_PIPELINE[2].id);
  const activeComponent = ALL_COMPONENTS.find((c) => c.id === selectedId) || ALL_COMPONENTS[0];

  return (
    <section
      id="system-architecture"
      aria-label={t('Interactive System Architecture')}
      className="border-t border-slate-200/80 dark:border-slate-800/80 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
              {t('SYSTEM ARCHITECTURE')}
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
              {t('Two Separated Pipelines: Measurement vs. Persistence')}
            </h2>
          </div>
          <p className="lg:col-span-5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
            {t('Select any component below to inspect its exact responsibility, technologies, and data flow.')}{' '}
            <strong className="font-semibold text-slate-900 dark:text-[#F8FAFC]">
              {t('MongoDB stores test history. It does not measure internet speed.')}
            </strong>
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-start">
          {/* Left 7 Cols: Dual Interactive Pipeline Diagram */}
          <div className="lg:col-span-7 space-y-6">
            {/* Pipeline 1: Live Measurement Path */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E1015] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200/80 dark:border-slate-800/80">
                <span className="font-mono text-xs font-semibold text-[#2563EB] dark:text-[#06B6D4]">
                  {t('01 · LIVE MEASUREMENT PIPELINE')}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {t('Real-Time HTTP Path')}
                </span>
              </div>

              <div
                role="tablist"
                aria-label={t('Measurement pipeline components')}
                className="mt-4 flex flex-col gap-2"
              >
                {MEASUREMENT_PIPELINE.map((item, idx) => {
                  const Icon = item.icon;
                  const isSelected = item.id === activeComponent.id;
                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-controls="architecture-detail-panel"
                        onClick={() => setSelectedId(item.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-start transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                          isSelected
                            ? 'border-[#3B82F6] bg-[#3B82F6]/12 text-slate-900 dark:text-[#F8FAFC]'
                            : 'border-slate-200/90 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#07080A] text-slate-700 dark:text-[#94A3B8] hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isSelected
                                ? 'text-[#3B82F6] dark:text-[#06B6D4]'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{t(item.name)}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-500 truncate">
                              {t(item.role)}
                            </p>
                          </div>
                        </div>
                        <span dir="ltr" className="font-mono text-[11px] text-slate-400 shrink-0">
                          0{idx + 1}
                        </span>
                      </button>

                      {idx < MEASUREMENT_PIPELINE.length - 1 && (
                        <div className="flex justify-center py-0.5" aria-hidden="true">
                          <svg width="16" height="14" viewBox="0 0 16 14">
                            <line
                              x1="8"
                              y1="0"
                              x2="8"
                              y2="10"
                              className="stroke-[#3B82F6]/60"
                              strokeWidth="1.5"
                            />
                            <path
                              d="M 4.5 7.5 L 8 11.5 L 11.5 7.5"
                              fill="none"
                              className="stroke-[#06B6D4]"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Pipeline 2: Separate Persistence Layer */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E1015] p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200/80 dark:border-slate-800/80">
                <span className="font-mono text-xs font-semibold text-[#06B6D4]">
                  {t('02 · PERSISTENCE LAYER (HISTORY ONLY)')}
                </span>
                <span className="font-mono text-[11px] text-slate-500">
                  {t('Does not measure speed')}
                </span>
              </div>

              <div
                role="tablist"
                aria-label={t('Persistence layer components')}
                className="mt-4 flex flex-col gap-2"
              >
                {PERSISTENCE_PIPELINE.map((item, idx) => {
                  const Icon = item.icon;
                  const isSelected = item.id === activeComponent.id;
                  return (
                    <div key={item.id}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        aria-controls="architecture-detail-panel"
                        onClick={() => setSelectedId(item.id)}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl border px-4 py-3 text-start transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                          isSelected
                            ? 'border-[#06B6D4] bg-[#06B6D4]/10 text-slate-900 dark:text-[#F8FAFC]'
                            : 'border-slate-200/90 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#07080A] text-slate-700 dark:text-[#94A3B8] hover:border-slate-300 dark:hover:border-slate-700'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isSelected
                                ? 'text-[#06B6D4]'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{t(item.name)}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-500 truncate">
                              {t(item.role)}
                            </p>
                          </div>
                        </div>
                        <span dir="ltr" className="font-mono text-[11px] text-slate-400 shrink-0">
                          P{idx + 1}
                        </span>
                      </button>

                      {idx < PERSISTENCE_PIPELINE.length - 1 && (
                        <div className="flex justify-center py-0.5" aria-hidden="true">
                          <svg width="16" height="14" viewBox="0 0 16 14">
                            <line
                              x1="8"
                              y1="0"
                              x2="8"
                              y2="10"
                              className="stroke-[#06B6D4]/60"
                              strokeWidth="1.5"
                            />
                            <path
                              d="M 4.5 7.5 L 8 11.5 L 11.5 7.5"
                              fill="none"
                              className="stroke-[#06B6D4]"
                              strokeWidth="1.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right 5 Cols: Selected Architecture Component Inspector */}
          <div className="lg:col-span-5 lg:sticky lg:top-24">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeComponent.id}
                id="architecture-detail-panel"
                role="tabpanel"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E1015] p-6 sm:p-8"
              >
                <p className="font-mono text-xs text-[#2563EB] dark:text-[#06B6D4]">
                  {activeComponent.pipeline === 'measurement'
                    ? t('Measurement Pipeline Component')
                    : t('Persistence Layer Component')}
                </p>
                <h3 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {t(activeComponent.name)}
                </h3>
                <p className="mt-1 text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                  {t(activeComponent.role)}
                </p>

                <div className="mt-6 space-y-5 border-t border-slate-200/80 dark:border-slate-800/80 pt-5">
                  <div>
                    <h4 className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                      {t('Responsibility')}
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {t(activeComponent.responsibility)}
                    </p>
                  </div>

                  <div>
                    <h4 className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                      {t('Relevant Technologies')}
                    </h4>
                    <p
                      dir="ltr"
                      className="mt-2 font-mono text-xs leading-relaxed text-[#2563EB] dark:text-[#06B6D4]"
                    >
                      {activeComponent.technologies.join(' · ')}
                    </p>
                  </div>

                  <div>
                    <h4 className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                      {t('Data Flow')}
                    </h4>
                    <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                      {t(activeComponent.dataFlow)}
                    </p>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
