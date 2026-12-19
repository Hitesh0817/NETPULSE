import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useI18n } from '../../i18n/I18nContext.jsx';

const WORKFLOW_STAGES = [
  {
    number: '01',
    id: 'latency',
    label: 'LATENCY',
    title: 'Uncached HTTP Round-Trip Probes',
    summary: 'Measure HTTP round-trip time using repeated uncached requests.',
    details:
      'NETPULSE issues sequential GET /api/speedtest/ping requests with unique cache-busting parameters and Cache-Control: no-store. After discarding initial warmup connection setup, monotonic performance.now() deltas establish mean HTTP latency and consecutive-sample jitter.',
    endpoint: 'GET /api/speedtest/ping',
    output: 'Mean HTTP RTT (ms) & Jitter (ms)',
  },
  {
    number: '02',
    id: 'download',
    label: 'DOWNLOAD',
    title: 'Multi-Stream Binary Download',
    summary: 'Measure throughput using actual downloaded bytes and elapsed time.',
    details:
      'Parallel fetch workers stream high-entropy binary chunks from GET /api/speedtest/download. As each ReadableStream chunk arrives, its exact byteLength is accumulated and combined with monotonic elapsed time to feed live speedometer and Chart.js samples.',
    endpoint: 'GET /api/speedtest/download',
    output: 'Live & Final Download Mbps + Peak',
  },
  {
    number: '03',
    id: 'upload',
    label: 'UPLOAD',
    title: 'Server-Confirmed Binary Upload',
    summary: 'Measure upload throughput using backend-confirmed received bytes.',
    details:
      'Incompressible random buffers generated via Web Crypto are transmitted over concurrent POST /api/speedtest/upload streams. The Express backend counts and immediately discards the incoming bytes without persisting them, returning receivedBytes to confirm final upload throughput.',
    endpoint: 'POST /api/speedtest/upload',
    output: 'Server-Confirmed Upload Mbps + Peak',
  },
  {
    number: '04',
    id: 'results',
    label: 'RESULTS',
    title: 'Final Diagnostics & Persistence',
    summary: 'Calculate and display measured performance transparently.',
    details:
      'Completed measurements lock onto the gauge and metric cards, render complete Chart.js telemetry, allow one-click copy, and automatically persist to MongoDB via POST /api/results (or fall back honestly to temporary browser session storage when MongoDB is unconfigured).',
    endpoint: 'POST /api/results (on completion only)',
    output: 'Complete Diagnostic Record & CSV Export',
  },
];

export function TestingWorkflowTimeline() {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState(WORKFLOW_STAGES[0].id);
  const activeStage = WORKFLOW_STAGES.find((stage) => stage.id === selectedId) || WORKFLOW_STAGES[0];
  const activeIndex = WORKFLOW_STAGES.findIndex((stage) => stage.id === activeStage.id);

  return (
    <section
      aria-label={t('How NETPULSE Works')}
      className="border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-100/60 dark:bg-[#0E1015]/60 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
              {t('EXECUTION SEQUENCE')}
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
              {t('How NETPULSE Works')}
            </h2>
          </div>
          <p className="max-w-md text-sm text-slate-600 dark:text-[#94A3B8]">
            {t(
              'Select any stage to inspect the deterministic sequence executed whenever you start a test.'
            )}
          </p>
        </div>

        {/* Connected Stage Selector Timeline */}
        <div
          role="tablist"
          aria-label={t('Testing workflow stages')}
          className="mt-12 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {WORKFLOW_STAGES.map((stage, idx) => {
            const isSelected = stage.id === activeStage.id;
            const isCompleted = idx < activeIndex;
            return (
              <button
                key={stage.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                aria-controls={`workflow-panel-${stage.id}`}
                id={`workflow-tab-${stage.id}`}
                onClick={() => setSelectedId(stage.id)}
                className={`relative rounded-xl border p-5 text-start transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                  isSelected
                    ? 'border-[#3B82F6] bg-white dark:bg-[#07080A] text-slate-900 dark:text-[#F8FAFC]'
                    : 'border-slate-200 dark:border-slate-800/90 bg-white/70 dark:bg-[#0E1015] text-slate-600 dark:text-[#94A3B8] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-mono text-xs font-semibold ${
                      isSelected
                        ? 'text-[#3B82F6] dark:text-[#06B6D4]'
                        : isCompleted
                          ? 'text-slate-900 dark:text-slate-300'
                          : 'text-slate-400 dark:text-slate-600'
                    }`}
                  >
                    {stage.number} — {t(stage.label)}
                  </span>
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${
                      isSelected
                        ? 'bg-[#06B6D4]'
                        : isCompleted
                          ? 'bg-[#3B82F6]/60'
                          : 'bg-slate-300 dark:bg-slate-700'
                    }`}
                  />
                </div>
                <p className="mt-3 text-sm font-medium leading-snug text-slate-800 dark:text-slate-200">
                  {t(stage.summary)}
                </p>
              </button>
            );
          })}
        </div>

        {/* Active Stage Technical Breakdown */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeStage.id}
            role="tabpanel"
            id={`workflow-panel-${activeStage.id}`}
            aria-labelledby={`workflow-tab-${activeStage.id}`}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="mt-6 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#07080A] p-6 sm:p-8"
          >
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-8">
                <p className="font-mono text-xs text-[#2563EB] dark:text-[#06B6D4]">
                  {t('Stage {number}', { number: activeStage.number })} · {t(activeStage.label)}
                </p>
                <h3 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                  {t(activeStage.title)}
                </h3>
                <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                  {t(activeStage.details)}
                </p>
              </div>

              <dl className="lg:col-span-4 space-y-4 border-t border-slate-200/80 dark:border-slate-800/80 pt-5 lg:border-t-0 lg:border-s lg:ps-6 lg:pt-0">
                <div>
                  <dt className="font-mono text-[11px] text-slate-500 dark:text-slate-500">
                    {t('Active Route')}
                  </dt>
                  <dd
                    dir="ltr"
                    className="mt-1 font-mono text-xs font-medium text-[#2563EB] dark:text-[#06B6D4]"
                  >
                    {activeStage.endpoint}
                  </dd>
                </div>
                <div>
                  <dt className="font-mono text-[11px] text-slate-500 dark:text-slate-500">
                    {t('Measured Output')}
                  </dt>
                  <dd className="mt-1 font-mono text-xs font-medium text-slate-900 dark:text-[#F8FAFC]">
                    {t(activeStage.output)}
                  </dd>
                </div>
              </dl>
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
    </section>
  );
}
