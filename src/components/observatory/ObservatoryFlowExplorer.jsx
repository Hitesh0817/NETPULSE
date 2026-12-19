import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe, Cpu, Server, ArrowLeftRight, BarChart3 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';

const OBSERVATORY_NODES = [
  {
    id: 'browser',
    step: '01',
    label: 'Browser',
    shortLabel: 'Client Environment',
    icon: Globe,
    summary:
      'Initiates real HTTP streams directly from your device using standard browser APIs without plugins or background daemons.',
    mechanics:
      'Reads binary chunks via ReadableStream, transmits incompressible memory buffers via XMLHttpRequest/Fetch, timestamps round trips with monotonic performance.now(), and cancels immediately via AbortController.',
    scopeNote: 'Reflects actual browser-level TCP/TLS transport conditions on your active device.',
  },
  {
    id: 'engine',
    step: '02',
    label: 'NETPULSE Measurement Engine',
    shortLabel: 'Decoupled JS Orchestrator',
    icon: Cpu,
    summary:
      'Coordinates sequential Ping (HTTP), parallel Download, and parallel Upload stages completely decoupled from React UI rendering.',
    mechanics:
      'Enforces single-run concurrency locking, monitors navigator.onLine drops, clamps safe transfer budgets, and emits live throughput and RTT samples strictly from real transferred bytes.',
    scopeNote: 'Zero simulated numbers, fallback estimates, or synthetic gauge animations.',
  },
  {
    id: 'server',
    step: '03',
    label: 'Test Server',
    shortLabel: 'Express Binary Endpoints',
    icon: Server,
    summary:
      'Streams high-entropy binary chunks for download and drains incoming upload streams directly in Node.js memory without touching disk.',
    mechanics:
      'Exposes /api/speedtest/ping, /download, /upload, and /servers with strict no-store cache headers, upload size guards, and server-confirmed receivedBytes acknowledgements.',
    scopeNote: 'Reports its configured single-node topology transparently without invented locations.',
  },
  {
    id: 'transfer',
    step: '04',
    label: 'Data Transfer',
    shortLabel: 'Uncached Binary Payloads',
    icon: ArrowLeftRight,
    summary:
      'Moves actual uncached binary payloads in both directions so intermediary caches and compression proxies cannot skew readings.',
    mechanics:
      'Download streams pull random bytes across concurrent channels; upload payloads are generated in browser memory via Web Crypto and immediately discarded by the server after counting.',
    scopeNote: 'Test payloads are never stored on disk or written into MongoDB.',
  },
  {
    id: 'results',
    step: '05',
    label: 'Measurement Results',
    shortLabel: 'Transparent Diagnostics',
    icon: BarChart3,
    summary:
      'Derives final Download Mbps, server-confirmed Upload Mbps, HTTP latency, and consecutive-sample jitter directly from observed bytes and time.',
    mechanics:
      'Displays Packet Loss as N/A when unsupported over standard HTTP, plots live Chart.js telemetry, and records completed runs to MongoDB (or temporary browser guest history) upon completion.',
    scopeNote: 'Cancelled or failed runs are never saved to history.',
  },
];

export function ObservatoryFlowExplorer() {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useState(OBSERVATORY_NODES[0].id);
  const selectedIndex = OBSERVATORY_NODES.findIndex((node) => node.id === selectedId);
  const activeNode = OBSERVATORY_NODES[selectedIndex] || OBSERVATORY_NODES[0];

  return (
    <section
      id="network-observatory"
      aria-label={t('Interactive Network Observatory')}
      className="relative border-t border-slate-200/80 dark:border-slate-800/80 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-7">
            <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
              {t('INTERACTIVE OBSERVATORY')}
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
              {t('Trace How a Measurement Moves Through the Network')}
            </h2>
          </div>
          <p className="lg:col-span-5 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
            {t(
              'Select any stage in the measurement path to inspect how NETPULSE moves real bytes between your browser, the measurement engine, and the test server.'
            )}
          </p>
        </div>

        {/* Interactive Connected Node Schematic */}
        <div className="mt-12 rounded-2xl border border-slate-200 dark:border-slate-800/90 bg-white dark:bg-[#0E1015] p-6 sm:p-8">
          {/* Desktop Animated SVG Signal Rail */}
          <div className="hidden lg:block mb-6" aria-hidden="true">
            <svg viewBox="0 0 1000 36" className="h-9 w-full overflow-visible">
              <line
                x1="80"
                y1="18"
                x2="920"
                y2="18"
                className="stroke-slate-200 dark:stroke-slate-800"
                strokeWidth="2"
              />
              <motion.line
                x1="80"
                y1="18"
                x2={80 + (selectedIndex / (OBSERVATORY_NODES.length - 1)) * 840}
                y2="18"
                stroke="url(#observatoryFlowGrad)"
                strokeWidth="2.5"
                strokeLinecap="round"
                initial={false}
                animate={{
                  x2: 80 + (selectedIndex / (OBSERVATORY_NODES.length - 1)) * 840,
                }}
                transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              />
              <defs>
                <linearGradient id="observatoryFlowGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#2563EB" />
                  <stop offset="100%" stopColor="#06B6D4" />
                </linearGradient>
              </defs>
              {OBSERVATORY_NODES.map((node, idx) => {
                const cx = 80 + (idx / (OBSERVATORY_NODES.length - 1)) * 840;
                const reached = idx <= selectedIndex;
                const current = idx === selectedIndex;
                return (
                  <g key={node.id}>
                    <circle
                      cx={cx}
                      cy="18"
                      r={current ? 7 : 4.5}
                      className={
                        current
                          ? 'fill-[#06B6D4] stroke-[#3B82F6]/40'
                          : reached
                            ? 'fill-[#3B82F6]'
                            : 'fill-slate-300 dark:fill-slate-700'
                      }
                      strokeWidth={current ? 4 : 0}
                    />
                  </g>
                );
              })}
            </svg>
          </div>

          {/* Interactive Component Selector Buttons */}
          <div
            role="tablist"
            aria-label={t('Network measurement path components')}
            className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5"
          >
            {OBSERVATORY_NODES.map((node) => {
              const Icon = node.icon;
              const isSelected = node.id === activeNode.id;

              return (
                <button
                  key={node.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`observatory-panel-${node.id}`}
                  id={`observatory-tab-${node.id}`}
                  onClick={() => setSelectedId(node.id)}
                  className={`group flex items-start gap-3 rounded-xl border p-4 text-start transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6] ${
                    isSelected
                      ? 'border-[#3B82F6] bg-[#3B82F6]/10 text-slate-900 dark:text-[#F8FAFC]'
                      : 'border-slate-200 dark:border-slate-800/80 bg-slate-50/70 dark:bg-[#07080A] text-slate-700 dark:text-[#94A3B8] hover:border-slate-300 dark:hover:border-slate-700 hover:text-slate-900 dark:hover:text-[#F8FAFC]'
                  }`}
                >
                  <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 transition-colors ${
                      isSelected
                        ? 'text-[#3B82F6] dark:text-[#06B6D4]'
                        : 'text-slate-400 dark:text-slate-500 group-hover:text-[#3B82F6]'
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p dir="ltr" className="font-mono text-[11px] text-slate-500 dark:text-slate-500">
                      {node.step}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold leading-snug">{t(node.label)}</p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Node Detailed Inspector */}
          <div className="mt-6 border-t border-slate-200/80 dark:border-slate-800/80 pt-6">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeNode.id}
                role="tabpanel"
                id={`observatory-panel-${activeNode.id}`}
                aria-labelledby={`observatory-tab-${activeNode.id}`}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 gap-6 lg:grid-cols-12"
              >
                <div className="lg:col-span-5">
                  <p className="font-mono text-xs text-[#2563EB] dark:text-[#06B6D4]">
                    {activeNode.step} · {t(activeNode.shortLabel)}
                  </p>
                  <h3 className="mt-2 font-display text-2xl font-bold text-slate-900 dark:text-[#F8FAFC]">
                    {t(activeNode.label)}
                  </h3>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                    {t(activeNode.summary)}
                  </p>
                </div>

                <div className="lg:col-span-7 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50 dark:bg-[#07080A] p-4">
                    <p className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {t('Technical Mechanism')}
                    </p>
                    <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {t(activeNode.mechanics)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50 dark:bg-[#07080A] p-4">
                    <p className="font-mono text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      {t('Integrity Boundary')}
                    </p>
                    <p className="mt-2 text-xs sm:text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                      {t(activeNode.scopeNote)}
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
