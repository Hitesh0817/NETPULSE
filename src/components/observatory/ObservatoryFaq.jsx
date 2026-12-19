import { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext.jsx';

const FAQ_ITEMS = [
  {
    id: 'faq-1',
    question: 'How does NETPULSE measure internet speed?',
    answer:
      'NETPULSE runs a three-stage live measurement from your browser against the configured Express test server: repeated uncached HTTP ping probes for latency and jitter, parallel binary HTTP download streams counting actual received ReadableStream bytes, and parallel incompressible binary upload streams reconciled against backend-confirmed receivedBytes.',
  },
  {
    id: 'faq-2',
    question: 'Are the displayed speed values simulated?',
    answer:
      'No. Every number on the speedometer, metric cards, and Chart.js graphs comes directly from actual transferred bytes and monotonic performance.now() timing. Visual needle smoothing only interpolates between real incoming engine samples and stops immediately when the test completes, errors, or is cancelled.',
  },
  {
    id: 'faq-3',
    question: 'What is the difference between HTTP latency and ICMP ping?',
    answer:
      'Standard web browsers cannot open raw ICMP sockets. NETPULSE measures HTTP round-trip time over TCP/TLS to /api/speedtest/ping with cache prevention. Because HTTP latency includes application-layer request/response handling, it is slightly higher than kernel-level ICMP ping and is explicitly labeled HTTP Latency.',
  },
  {
    id: 'faq-4',
    question: 'Why do internet speeds fluctuate?',
    answer:
      'Throughput varies with Wi-Fi signal quality, router congestion, concurrent device traffic, VPN overhead, ISP routing load, TCP slow-start behavior, and distance to the test server.',
  },
  {
    id: 'faq-5',
    question: 'How is upload speed confirmed?',
    answer:
      'The Express endpoint POST /api/speedtest/upload streams and immediately discards incoming binary bytes in memory without writing to disk or MongoDB, then returns the exact receivedBytes count. The engine uses those server-confirmed byte totals to compute final upload throughput.',
  },
  {
    id: 'faq-6',
    question: 'Where are test results stored?',
    answer:
      'When MONGODB_URI is configured and MongoDB is connected, completed results are saved server-side via POST /api/results. When MongoDB is not configured or unavailable, the API returns 503 DATABASE_UNAVAILABLE and the browser falls back transparently to temporary guest sessionStorage that clears when the session ends.',
  },
  {
    id: 'faq-7',
    question: 'Why can packet loss display N/A?',
    answer:
      'Because standard browser HTTP runs over TCP, dropped packets are retransmitted below the browser API layer and cannot be accurately counted from Fetch/XHR transfers. Rather than inventing a number, NETPULSE reports packetLossStatus as unavailable and displays N/A.',
  },
  {
    id: 'faq-8',
    question: 'Does NETPULSE use multiple test servers?',
    answer:
      'The server selection API and UI support both automatic lowest-latency probing and manual selection, while the current deployment runs in an honest single-server configuration pointing to the primary application host node. NETPULSE never invents fake geographic locations.',
  },
  {
    id: 'faq-9',
    question: 'Can local testing guarantee real-world internet performance?',
    answer:
      'No. Automated unit, UI, and local loopback HTTP tests verify software correctness, math accuracy, and streaming integrity, but loopback transfers measure host throughput rather than external ISP capacity. Real-world WAN verification requires deploying against an external network path.',
  },
];

export function ObservatoryFaq() {
  const { t } = useI18n();
  const [openId, setOpenId] = useState(FAQ_ITEMS[0].id);

  return (
    <section
      aria-label={t('Frequently Asked Questions')}
      className="border-t border-slate-200/80 dark:border-slate-800/80 py-20 sm:py-28"
    >
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <p className="font-mono text-xs font-medium tracking-wider text-[#2563EB] dark:text-[#06B6D4]">
          {t('TECHNICAL FAQ')}
        </p>
        <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC] sm:text-4xl">
          {t('Common Questions About NETPULSE')}
        </h2>

        <div className="mt-10 divide-y divide-slate-200 dark:divide-slate-800/90 border-y border-slate-200 dark:border-slate-800/90">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openId === item.id;
            return (
              <div key={item.id}>
                <h3>
                  <button
                    type="button"
                    id={`faq-button-${item.id}`}
                    aria-expanded={isOpen}
                    aria-controls={`faq-panel-${item.id}`}
                    onClick={() => setOpenId(isOpen ? null : item.id)}
                    className="flex w-full items-center justify-between gap-4 py-5 text-start text-sm sm:text-base font-semibold text-slate-900 dark:text-[#F8FAFC] hover:text-[#2563EB] dark:hover:text-[#06B6D4] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3B82F6]"
                  >
                    <span className="flex min-w-0 items-baseline gap-3">
                      <span dir="ltr" className="shrink-0 font-mono text-xs text-slate-400 dark:text-slate-600">
                        0{idx + 1}
                      </span>
                      <span className="min-w-0 break-words">{t(item.question)}</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-[#3B82F6] dark:text-[#06B6D4]' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </h3>

                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={`faq-panel-${item.id}`}
                      role="region"
                      aria-labelledby={`faq-button-${item.id}`}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="pb-6 ps-7 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
                        {t(item.answer)}
                      </p>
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
