import { useI18n } from '../../i18n/I18nContext.jsx';

const DEVELOPMENT_STAGES = [
  {
    number: '01',
    name: 'Foundation',
    status: 'Implementation Complete',
    completed: true,
    detail:
      'Pure ES6+ JavaScript architecture, Express server bootstrap, Mongoose connection manager, security middleware, and responsive dual-theme layout.',
  },
  {
    number: '02',
    name: 'Speed Testing Engine',
    status: 'Implementation Complete',
    completed: true,
    detail:
      'Decoupled SpeedTestEngine with repeated uncached HTTP latency probes, consecutive-sample jitter, parallel download/upload transfers, and AbortController cancellation.',
  },
  {
    number: '03',
    name: 'Backend Test Server',
    status: 'Implementation Complete',
    completed: true,
    detail:
      'Streaming /api/speedtest/download, memory-discarding /api/speedtest/upload with receivedBytes acknowledgement, uncached /ping, and honest single-node /servers manifest.',
  },
  {
    number: '04',
    name: 'Live Dashboard',
    status: 'Implementation Complete',
    completed: true,
    detail:
      'Live adaptive SVG speedometer driven by real engine samples, five metric cards, real-time Chart.js graphs, server selection, and cancellation/error states.',
  },
  {
    number: '05',
    name: 'Test History & Analytics',
    status: 'Implementation Complete (Mocked DB Tests)',
    completed: true,
    detail:
      'MongoDB /api/results CRUD APIs, auto-save on completion, honest temporary guest-mode fallback, longitudinal charts, trend analytics, and RFC-4180 CSV export.',
  },
  {
    number: '06',
    name: 'Production Optimization',
    status: 'Pending Production Verification',
    completed: false,
    detail:
      'Cross-device testing, slow/unstable network profiling, live MongoDB instance validation, external real-world WAN verification, and deployment tuning.',
  },
];

export function DevelopmentTimeline() {
  const { t } = useI18n();

  return (
    <section
      aria-label={t('Development Journey')}
      className="border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-100/50 dark:bg-[#0E1015]/50 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
            {t('DEVELOPMENT JOURNEY')}
          </p>
          <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
            {t('Engineering Milestones & Verification Status')}
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
            {t(
              'Transparent record of completed implementation phases versus upcoming production deployment and external WAN verification work.'
            )}
          </p>
        </div>

        <ol className="mt-12 grid grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-2 lg:grid-cols-3">
          {DEVELOPMENT_STAGES.map((stage) => (
            <li
              key={stage.number}
              className="border-t border-slate-300 dark:border-slate-800 pt-5"
            >
              <div className="flex items-baseline justify-between gap-3">
                <span className="font-mono text-xs font-semibold text-[#3B82F6] dark:text-[#06B6D4]">
                  {stage.number} — {t(stage.name)}
                </span>
              </div>
              <p
                className={`mt-2 font-mono text-[11px] font-medium ${
                  stage.completed
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {t(stage.status)}
              </p>
              <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                {t(stage.detail)}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
