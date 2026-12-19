import { motion } from 'framer-motion';
import { ArrowRight, Compass } from 'lucide-react';
import { NetworkTopologyCanvas } from '../components/observatory/NetworkTopologyCanvas.jsx';
import { ObservatoryFlowExplorer } from '../components/observatory/ObservatoryFlowExplorer.jsx';
import { HomeCapabilitiesSection } from '../components/observatory/HomeCapabilitiesSection.jsx';
import { TestingWorkflowTimeline } from '../components/observatory/TestingWorkflowTimeline.jsx';
import { MeasurementScienceSection } from '../components/observatory/MeasurementScienceSection.jsx';
import { useI18n } from '../i18n/I18nContext.jsx';

const PLATFORM_PRINCIPLES = [
  {
    index: '01',
    title: 'Real measurements',
    statement:
      'Every download, upload, and latency reading derives directly from live HTTP transfers executed by your browser.',
  },
  {
    index: '02',
    title: 'No simulated speeds',
    statement:
      'NETPULSE never runs fake progress ramps, placeholder telemetry tickers, or synthetic fallback numbers.',
  },
  {
    index: '03',
    title: 'Server-confirmed upload results',
    statement:
      'Upload throughput accounts for backend-verified receivedBytes acknowledgements while discarding payload data immediately.',
  },
  {
    index: '04',
    title: 'Transparent limitations',
    statement:
      'HTTP latency is explicitly distinguished from ICMP ping, packet loss shows N/A when unsupported, and single-server scope is disclosed openly.',
  },
  {
    index: '05',
    title: 'Clear historical records',
    statement:
      'Completed runs persist to MongoDB when configured or stay clearly labeled in temporary browser session storage — never silently misrepresented.',
  },
];

export function HomePage({ onStartSpeedTest, onNavigate, historyCount = 0 }) {
  const { t, isRtl } = useI18n();

  return (
    <div className="bg-[#F8FAFC] dark:bg-[#07080A] text-slate-900 dark:text-[#F8FAFC]">
      {/* A. Cinematic Observatory Hero */}
      <section
        aria-label={t('NETPULSE Hero')}
        className="relative overflow-hidden border-b border-slate-200/80 dark:border-slate-800/80"
      >
        {/* Atmospheric background radial lighting */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_75%_35%,rgba(59,130,246,0.14),transparent_55%),radial-gradient(ellipse_at_20%_80%,rgba(6,182,212,0.08),transparent_50%)] dark:bg-[radial-gradient(ellipse_at_75%_35%,rgba(59,130,246,0.18),transparent_55%),radial-gradient(ellipse_at_20%_80%,rgba(6,182,212,0.10),transparent_50%)]"
        />

        <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8 lg:py-28">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            {/* Editorial Narrative Column */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7"
            >
              <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
                {t('NETPULSE · THE NETWORK OBSERVATORY')}
              </p>

              <h1 className="mt-5 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-5xl lg:text-6xl leading-[1.08] sm:leading-[1.06]">
                {t('Beyond the Connection. Understand the Network.')}
              </h1>

              <p className="mt-6 max-w-xl text-base leading-relaxed text-slate-600 dark:text-[#94A3B8] sm:text-lg">
                {t(
                  'Discover how your internet connection performs through real-time measurements, intelligent diagnostics and transparent network insights.'
                )}
              </p>

              <div className="mt-9 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onStartSpeedTest}
                  className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-[#3B82F6] px-6 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#3B82F6]/25 hover:bg-[#2563EB] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
                >
                  {t('Start Speed Test')}
                  <ArrowRight
                    className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => onNavigate('about')}
                  className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl border border-slate-300 dark:border-slate-700/90 bg-white/80 dark:bg-[#0E1015]/90 px-6 py-3.5 text-sm font-medium text-slate-800 dark:text-[#F8FAFC] hover:border-[#3B82F6] dark:hover:border-[#06B6D4] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
                >
                  <Compass className="h-4 w-4 text-[#3B82F6] dark:text-[#06B6D4]" aria-hidden="true" />
                  {t('Explore the Observatory')}
                </button>
              </div>

              {/* Quiet Unboxed Grounding Metadata */}
              <div className="mt-10 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-200/80 dark:border-slate-800/80 pt-6 font-mono text-xs text-slate-500 dark:text-[#94A3B8]">
                <span>{t('Multi-stream HTTP Transfer')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('Server-Confirmed Upload')}</span>
                <span aria-hidden="true">·</span>
                <span>{t('Uncached HTTP RTT & Jitter')}</span>
                {historyCount > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('history')}
                      className="text-[#2563EB] dark:text-[#06B6D4] hover:underline"
                    >
                      {historyCount === 1
                        ? t('{count} Recorded Test', { count: historyCount })
                        : t('{count} Recorded Tests', { count: historyCount })}
                    </button>
                  </>
                )}
              </div>
            </motion.div>

            {/* Interactive 3D-Projected Network Topology Stage */}
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5"
            >
              <div className="relative h-[300px] sm:h-[380px] lg:h-[440px] w-full rounded-2xl border border-slate-200/90 dark:border-slate-800/90 bg-white/70 dark:bg-[#0E1015]/90 overflow-hidden">
                <NetworkTopologyCanvas
                  variant="hero"
                  ariaLabel={t(
                    'Interactive 3D-projected NETPULSE network topology with flowing data paths'
                  )}
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/80 bg-[#F8FAFC]/85 dark:bg-[#07080A]/80 px-4 py-2.5 backdrop-blur-sm font-mono text-[11px] text-slate-600 dark:text-[#94A3B8]">
                  <span>{t('Abstract Topology Lattice')}</span>
                  <span className="text-[#2563EB] dark:text-[#06B6D4]">
                    {t('Pointer Interactive')}
                  </span>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* B. Interactive Network Observatory */}
      <ObservatoryFlowExplorer />

      {/* C. Performance Capabilities */}
      <HomeCapabilitiesSection />

      {/* D. How NETPULSE Works */}
      <TestingWorkflowTimeline />

      {/* E. Measurement Science */}
      <MeasurementScienceSection />

      {/* F. Platform Principles — Editorial Manifesto Composition */}
      <section
        aria-label={t('Platform Principles')}
        className="border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-100/50 dark:bg-[#0E1015]/50 py-20 sm:py-28"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
                {t('PLATFORM PRINCIPLES')}
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
                {t('Empirical Honesty by Design')}
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                {t(
                  "Five architectural commitments that govern every line of NETPULSE's measurement engine, backend endpoints, and reporting interface."
                )}
              </p>
            </div>

            <ol className="lg:col-span-8 divide-y divide-slate-200 dark:divide-slate-800/90 border-y border-slate-200 dark:border-slate-800/90">
              {PLATFORM_PRINCIPLES.map((principle) => (
                <li
                  key={principle.index}
                  className="grid grid-cols-1 gap-3 py-6 sm:grid-cols-12 sm:items-baseline"
                >
                  <span
                    dir="ltr"
                    className="font-mono text-xs font-semibold text-[#3B82F6] dark:text-[#06B6D4] sm:col-span-2"
                  >
                    {principle.index}
                  </span>
                  <h3 className="font-display text-lg font-semibold text-slate-900 dark:text-[#F8FAFC] sm:col-span-4">
                    {t(principle.title)}
                  </h3>
                  <p className="text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8] sm:col-span-6">
                    {t(principle.statement)}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* G. Final Cinematic Closing CTA */}
      <section
        aria-label={t('Start Measuring')}
        className="relative overflow-hidden border-t border-slate-200/80 dark:border-slate-800/80 py-24 sm:py-32"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-65 dark:opacity-80"
        >
          <NetworkTopologyCanvas
            variant="closing"
            ariaLabel={t('Subtle closing network horizon mesh')}
          />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#F8FAFC] via-[#F8FAFC]/70 to-[#F8FAFC]/90 dark:from-[#07080A] dark:via-[#07080A]/65 dark:to-[#07080A]/90"
        />

        <div className="relative mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
          <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
            {t('READY WHEN YOU ARE')}
          </p>
          <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl lg:text-5xl">
            {t('Your Network Has a Story. Measure It.')}
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-sm sm:text-base leading-relaxed text-slate-600 dark:text-[#94A3B8]">
            {t(
              'Launch the live diagnostic dashboard to observe real-time download throughput, server-confirmed upload speed, HTTP latency, and jitter directly from your browser.'
            )}
          </p>

          <div className="mt-9 flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={onStartSpeedTest}
              className="inline-flex min-h-[48px] items-center gap-2.5 rounded-xl bg-[#3B82F6] px-7 py-3.5 text-sm font-semibold text-white shadow-lg shadow-[#3B82F6]/25 hover:bg-[#2563EB] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
            >
              {t('Start Speed Test')}
              <ArrowRight
                className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
