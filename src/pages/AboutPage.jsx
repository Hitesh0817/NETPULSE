import { motion } from 'framer-motion';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import { NetworkTopologyCanvas } from '../components/observatory/NetworkTopologyCanvas.jsx';
import { ArchitectureExhibition } from '../components/observatory/ArchitectureExhibition.jsx';
import { MethodologyExplorer } from '../components/observatory/MethodologyExplorer.jsx';
import { TechnologyEcosystem } from '../components/observatory/TechnologyEcosystem.jsx';
import { DevelopmentTimeline } from '../components/observatory/DevelopmentTimeline.jsx';
import { ObservatoryFaq } from '../components/observatory/ObservatoryFaq.jsx';
import { useI18n } from '../i18n/I18nContext.jsx';

const TRANSPARENCY_DISCLOSURES = [
  {
    code: 'T1',
    title: 'Single-Server Configuration Scope',
    detail:
      'While the server-selection API and UI support automatic and manual node selection, the current deployment runs as a single configured host node. NETPULSE never invents geographically distributed locations or synthetic edge cities.',
  },
  {
    code: 'T2',
    title: 'HTTP Latency vs. ICMP Ping',
    detail:
      'Browsers cannot emit raw ICMP echo packets. NETPULSE measures uncached HTTP round-trip times over TCP/TLS and labels them explicitly as HTTP Latency rather than equating them to kernel ICMP ping.',
  },
  {
    code: 'T3',
    title: 'MongoDB Persistence vs. Temporary Guest Mode',
    detail:
      'Persistent server-side history activates only when MONGODB_URI is configured and MongoDB is connected. Otherwise /api/results returns 503 DATABASE_UNAVAILABLE and the frontend operates in clearly labeled temporary browser sessionStorage mode.',
  },
  {
    code: 'T4',
    title: 'Local Automated Tests vs. External WAN Verification',
    detail:
      'Vitest unit, React Testing Library UI, Supertest API, and local HTTP loopback tests verify software logic and streaming integrity, but do not substitute for external wide-area internet verification or live production MongoDB load testing.',
  },
  {
    code: 'T5',
    title: 'Browser & Network Environment Factors',
    detail:
      'Observed throughput and latency reflect real end-to-end conditions including Wi-Fi interference, VPN tunnels, background traffic, browser TCP/TLS overhead, host CPU saturation, and routing distance to the test server.',
  },
];

export function AboutPage({ onNavigateToTest }) {
  const { t, isRtl } = useI18n();

  return (
    <div className="bg-[#F8FAFC] dark:bg-[#07080A] text-slate-900 dark:text-[#F8FAFC]">
      {/* A. Technical Exhibition Hero (Distinct Stacked Architectural Composition) */}
      <section
        aria-label={t('About NETPULSE Hero')}
        className="relative overflow-hidden border-b border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-6xl px-4 pt-14 pb-16 sm:px-6 sm:pt-20 sm:pb-24 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
            className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end"
          >
            <div className="lg:col-span-8">
              <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
                {t('ABOUT NETPULSE · TECHNICAL EXHIBITION')}
              </p>
              <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-5xl lg:text-6xl leading-[1.08] sm:leading-[1.06]">
                {t('Engineering Clarity Into Connectivity.')}
              </h1>
            </div>

            <div className="lg:col-span-4 lg:text-end">
              <button
                type="button"
                onClick={onNavigateToTest}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#3B82F6] px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-[#3B82F6]/20 hover:bg-[#2563EB] active:scale-[0.98] transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
              >
                {t('Open Speed Test')}
                <ArrowRight
                  className={`h-4 w-4 ${isRtl ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>
          </motion.div>

          {/* Wide Layered Orbital Topology Stage */}
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center"
          >
            <div className="lg:col-span-7 relative h-[220px] sm:h-[270px] rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E1015] overflow-hidden">
              <NetworkTopologyCanvas
                variant="about"
                ariaLabel={t('Layered orbital network architecture visualization')}
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 dark:border-slate-800/80 bg-[#F8FAFC]/85 dark:bg-[#07080A]/80 px-4 py-2 font-mono text-[11px] text-slate-500 dark:text-[#94A3B8]">
                <span>{t('Observatory Orbital Planes')}</span>
                <span className="text-[#2563EB] dark:text-[#06B6D4]">{t('Interactive Depth')}</span>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-4">
              <p className="text-base leading-relaxed text-slate-700 dark:text-slate-300">
                {t(
                  'NETPULSE is a full-stack JavaScript network diagnostics platform engineered to measure actual browser-to-server throughput and HTTP latency directly — with zero simulated numbers and full visibility into every limitation.'
                )}
              </p>
              <p className="text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                {t(
                  'Explore the interactive system architecture, per-metric formulas, verified software ecosystem, development milestones, and technical disclosures below.'
                )}
              </p>
            </div>
          </motion.div>
        </div>
      </section>

      {/* B. Interactive System Architecture */}
      <ArchitectureExhibition />

      {/* C. Interactive Measurement Methodology */}
      <MethodologyExplorer />

      {/* D. Verified Technology Ecosystem */}
      <TechnologyEcosystem />

      {/* E. Technical Development Journey */}
      <DevelopmentTimeline />

      {/* F. Interactive FAQ Accordion */}
      <ObservatoryFaq />

      {/* G. Prominent Transparency & Limitations Section */}
      <section
        aria-label={t('Transparency and Limitations')}
        className="border-t border-slate-200/80 dark:border-slate-800/80 bg-slate-100/70 dark:bg-[#0E1015] py-20 sm:py-28"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-start gap-3">
            <ShieldAlert
              className="mt-1 h-5 w-5 shrink-0 text-[#2563EB] dark:text-[#06B6D4]"
              aria-hidden="true"
            />
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
                {t('TRANSPARENCY & LIMITATIONS')}
              </p>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-3xl lg:text-4xl">
                {t('What NETPULSE Measures — and What It Does Not Claim')}
              </h2>
            </div>
          </div>

          <div className="mt-12 divide-y divide-slate-200 dark:divide-slate-800/90 border-y border-slate-200 dark:border-slate-800/90">
            {TRANSPARENCY_DISCLOSURES.map((item) => (
              <article
                key={item.code}
                className="grid grid-cols-1 gap-3 py-6 sm:grid-cols-12 sm:items-baseline"
              >
                <span
                  dir="ltr"
                  className="font-mono text-xs font-semibold text-[#3B82F6] dark:text-[#06B6D4] sm:col-span-1"
                >
                  {item.code}
                </span>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-[#F8FAFC] sm:col-span-4">
                  {t(item.title)}
                </h3>
                <p className="text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8] sm:col-span-7">
                  {t(item.detail)}
                </p>
              </article>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-[#94A3B8]">
              {t('Ready to run a live measurement against the configured NETPULSE backend node?')}
            </p>
            <button
              type="button"
              onClick={onNavigateToTest}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#3B82F6] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2563EB] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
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
