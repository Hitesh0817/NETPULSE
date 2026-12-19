import { useState } from 'react';
import { motion } from 'framer-motion';
import { useI18n } from '../../i18n/I18nContext.jsx';

/**
 * Verified technology inventory matching package.json and actual source modules.
 * Lists zero unused or speculative dependencies.
 */
const VERIFIED_TECHNOLOGIES = [
  {
    id: 'react',
    name: 'React',
    category: 'frontend',
    role: 'Component UI runtime powering the Observatory, Speed Test dashboard, and History views.',
  },
  {
    id: 'vite',
    name: 'Vite',
    category: 'frontend',
    role: 'Fast ES Module development middleware mounted inside Express and production asset bundler.',
  },
  {
    id: 'esm',
    name: 'JavaScript ES Modules',
    category: 'frontend',
    role: 'Pure ES6+ JavaScript across frontend, decoupled SpeedTestEngine, backend, and tests (no TypeScript).',
  },
  {
    id: 'tailwind',
    name: 'Tailwind CSS',
    category: 'frontend',
    role: 'Utility styling system (v4) with explicit dark/light custom variant tokens.',
  },
  {
    id: 'framer',
    name: 'Framer Motion',
    category: 'frontend',
    role: 'Accessible section transitions, accordion reveals, and interactive architectural state animations.',
  },
  {
    id: 'chartjs',
    name: 'Chart.js',
    category: 'frontend',
    role: 'Real-time live telemetry graphs on the dashboard and chronological trend charts in History.',
  },
  {
    id: 'lucide',
    name: 'Lucide React',
    category: 'frontend',
    role: 'Crisp vector affordance icons across navigation, controls, and diagnostic diagrams.',
  },
  {
    id: 'nodejs',
    name: 'Node.js',
    category: 'backend',
    role: 'Server runtime executing binary download streaming, upload draining, and API orchestration.',
  },
  {
    id: 'express',
    name: 'Express.js',
    category: 'backend',
    role: 'HTTP server handling /api/health, /api/speedtest/* binary endpoints, and /api/results CRUD with Helmet and rate limiting.',
  },
  {
    id: 'mongodb',
    name: 'MongoDB',
    category: 'backend',
    role: 'Optional persistent document store for completed speed test history when MONGODB_URI is configured.',
  },
  {
    id: 'mongoose',
    name: 'Mongoose',
    category: 'backend',
    role: 'Schema modeling, connection lifecycle management, and indexed testId deduplication for SpeedTestResult.',
  },
  {
    id: 'vitest',
    name: 'Vitest',
    category: 'testing',
    role: 'Automated test runner executing unit, React Testing Library UI, Supertest API, and loopback socket suites.',
  },
];

const FILTERS = [
  { id: 'all', label: 'All Verified' },
  { id: 'frontend', label: 'Frontend' },
  { id: 'backend', label: 'Backend & Storage' },
  { id: 'testing', label: 'Testing' },
];

export function TechnologyEcosystem() {
  const { t } = useI18n();
  const [filter, setFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(VERIFIED_TECHNOLOGIES[0].id);

  const visibleTech =
    filter === 'all'
      ? VERIFIED_TECHNOLOGIES
      : VERIFIED_TECHNOLOGIES.filter((item) => item.category === filter);

  const activeTech =
    visibleTech.find((item) => item.id === selectedId) || visibleTech[0] || VERIFIED_TECHNOLOGIES[0];

  return (
    <section
      aria-label={t('Technology Ecosystem')}
      className="border-t border-slate-200/80 dark:border-slate-800/80 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
              {t('TECHNOLOGY ECOSYSTEM')}
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
              {t('Verified Stack in Active Use')}
            </h2>
          </div>

          {/* Interactive Layer Filter */}
          <div
            role="tablist"
            aria-label={t('Filter technologies by layer')}
            className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-lg bg-slate-100 dark:bg-[#0E1015] p-1 self-start"
          >
            {FILTERS.map((item) => {
              const selected = filter === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setFilter(item.id)}
                  className={`min-h-[40px] sm:min-h-[32px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                    selected
                      ? 'bg-white dark:bg-[#07080A] text-slate-900 dark:text-[#F8FAFC] shadow-sm'
                      : 'text-slate-600 dark:text-[#94A3B8] hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  {t(item.label)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Interactive Stack Matrix */}
          <div className="lg:col-span-8 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {visibleTech.map((tech) => {
              const isSelected = tech.id === activeTech.id;
              return (
                <button
                  key={tech.id}
                  type="button"
                  onClick={() => setSelectedId(tech.id)}
                  aria-pressed={isSelected}
                  className={`min-w-0 rounded-xl border px-3 py-3 sm:px-4 sm:py-3.5 text-start transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                    isSelected
                      ? 'border-[#3B82F6] bg-[#3B82F6]/10 text-slate-900 dark:text-[#F8FAFC]'
                      : 'border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E1015] text-slate-700 dark:text-[#94A3B8] hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    {t(tech.category)}
                  </p>
                  <p className="mt-1 font-display text-sm font-semibold break-words">{tech.name}</p>
                </button>
              );
            })}
          </div>

          {/* Selected Technology Detail Panel */}
          <motion.div
            key={activeTech.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="lg:col-span-4 rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E1015] p-6 flex flex-col justify-between"
          >
            <div>
              <p className="font-mono text-xs uppercase tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
                {t('{category} Layer', { category: t(activeTech.category) })}
              </p>
              <h3 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                {activeTech.name}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                {t(activeTech.role)}
              </p>
            </div>
            <p className="mt-6 border-t border-slate-200/80 dark:border-slate-800/80 pt-4 font-mono text-[11px] text-slate-500">
              {t('Verified directly against package.json and active source files.')}
            </p>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
