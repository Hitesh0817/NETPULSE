import { useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useI18n } from '../../i18n/I18nContext.jsx';

export const INTRO_MIN_DURATION_MS = 1600;
export const INTRO_REDUCED_DURATION_MS = 350;
export const INTRO_MAX_DURATION_MS = 2100;

function createIntroTopology(compact) {
  const nodeCount = compact ? 16 : 28;
  const nodes = [];

  for (let i = 0; i < nodeCount; i += 1) {
    const angle = (i / nodeCount) * Math.PI * 2 + (i % 3) * 0.35;
    const ring = 0.32 + (i % 4) * 0.22;
    nodes.push({
      x: Math.cos(angle) * ring * 1.15,
      y: Math.sin(angle * 1.3) * ring * 0.72,
      z: Math.sin(angle) * ring,
      radius: i % 5 === 0 ? 2.8 : 1.7,
      cyan: i % 3 === 0,
      delayFactor: (i % 7) / 7,
    });
  }

  const edges = [];
  for (let i = 0; i < nodes.length; i += 1) {
    let links = 0;
    for (let j = i + 1; j < nodes.length && links < 3; j += 1) {
      const dx = nodes[i].x - nodes[j].x;
      const dy = nodes[i].y - nodes[j].y;
      const dz = nodes[i].z - nodes[j].z;
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dist < (compact ? 0.92 : 0.78)) {
        edges.push({ a: i, b: j, threshold: (i / nodes.length) * 0.55 });
        links += 1;
      }
    }
  }

  const particles = Array.from({ length: compact ? 14 : 28 }, (_, idx) => ({
    x: ((idx * 37) % 100) / 100,
    y: ((idx * 61) % 100) / 100,
    speedY: 0.015 + (idx % 4) * 0.008,
    size: idx % 3 === 0 ? 1.8 : 1.1,
    cyan: idx % 2 === 0,
  }));

  const signals = edges.slice(0, compact ? 8 : 16).map((edge, idx) => ({
    edgeIndex: idx,
    offset: (idx * 0.29) % 1,
    speed: 0.45 + (idx % 4) * 0.14,
    cyan: idx % 2 === 0,
  }));

  return { nodes, edges, particles, signals };
}

/**
 * Full-screen cinematic introduction for NETPULSE — The Network Observatory.
 * Renders an original Canvas + SVG topology initialization sequence and guarantees
 * clean dismissal within [INTRO_MIN_DURATION_MS, INTRO_MAX_DURATION_MS] without
 * waiting on backend APIs, MongoDB, or active speed measurements.
 */
export function IntroLoader({
  onComplete,
  exiting = false,
  minDurationMs = INTRO_MIN_DURATION_MS,
  maxDurationMs = INTRO_MAX_DURATION_MS,
}) {
  const { t } = useI18n();
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const completedRef = useRef(false);
  const fmReducedMotion = useReducedMotion();
  const mediaReducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prefersReducedMotion = Boolean(fmReducedMotion || mediaReducedMotion);

  useEffect(() => {
    completedRef.current = false;

    const finish = () => {
      if (completedRef.current) return;
      completedRef.current = true;
      onComplete?.();
    };

    const effectiveMinMs = prefersReducedMotion
      ? Math.min(minDurationMs, INTRO_REDUCED_DURATION_MS)
      : minDurationMs;
    const effectiveMaxMs = Math.max(effectiveMinMs, maxDurationMs);

    let minElapsed = false;
    let assetsReady = false;

    const tryComplete = () => {
      if (minElapsed && assetsReady) {
        finish();
      }
    };

    const minTimer = window.setTimeout(() => {
      minElapsed = true;
      tryComplete();
    }, effectiveMinMs);

    const maxTimer = window.setTimeout(() => {
      finish();
    }, effectiveMaxMs);

    // Essential initial UI asset readiness (fonts when available); never blocks on APIs or DB.
    let cancelled = false;
    const readyPromise =
      typeof document !== 'undefined' && document.fonts && document.fonts.ready
        ? Promise.resolve(document.fonts.ready).catch(() => {})
        : Promise.resolve();

    readyPromise.then(() => {
      if (cancelled) return;
      assetsReady = true;
      tryComplete();
    });

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        finish();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelled = true;
      window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onComplete, minDurationMs, maxDurationMs, prefersReducedMotion]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) {
      return undefined;
    }

    let ctx = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }

    if (!ctx || typeof ctx.clearRect !== 'function') {
      return undefined;
    }

    let width = container.clientWidth || 1280;
    let height = container.clientHeight || 720;
    let compact = width < 640;
    let topology = createIntroTopology(compact);

    const resize = () => {
      const nextWidth = container.clientWidth || 1280;
      const nextHeight = container.clientHeight || 720;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = nextWidth;
      height = nextHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      if (typeof ctx.setTransform === 'function') {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }

      const nextCompact = width < 640;
      if (nextCompact !== compact) {
        compact = nextCompact;
        topology = createIntroTopology(compact);
      }
    };

    resize();

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);
    }

    let rafId = null;
    const startTime = performance.now();

    const drawFrame = (now) => {
      const elapsedSec = (now - startTime) / 1000;
      const revealProgress = prefersReducedMotion ? 1 : Math.min(1, elapsedSec / 0.85);

      ctx.clearRect(0, 0, width, height);

      // Subtle atmospheric illumination
      if (typeof ctx.createRadialGradient === 'function') {
        const aura = ctx.createRadialGradient(
          width * 0.5,
          height * 0.46,
          8,
          width * 0.5,
          height * 0.46,
          Math.max(width, height) * 0.55
        );
        aura.addColorStop(0, 'rgba(59, 130, 246, 0.16)');
        aura.addColorStop(0.45, 'rgba(6, 182, 212, 0.06)');
        aura.addColorStop(1, 'rgba(7, 8, 10, 0)');
        ctx.fillStyle = aura;
        ctx.fillRect(0, 0, width, height);
      }

      // Ambient drifting particles
      for (let i = 0; i < topology.particles.length; i += 1) {
        const p = topology.particles[i];
        const py = prefersReducedMotion ? p.y : (p.y - elapsedSec * p.speedY + 10) % 1;
        ctx.fillStyle = p.cyan ? 'rgba(6, 182, 212, 0.28)' : 'rgba(59, 130, 246, 0.26)';
        ctx.beginPath();
        ctx.arc(p.x * width, py * height, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      const yaw = prefersReducedMotion ? 0.3 : elapsedSec * 0.22;
      const pitch = 0.24;
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      const scale = Math.min(width, height) * (compact ? 0.44 : 0.48);
      const centerX = width * 0.5;
      const centerY = height * 0.48;
      const cameraZ = 2.7;

      const projected = topology.nodes.map((node) => {
        const x1 = node.x * cosY - node.z * sinY;
        const z1 = node.x * sinY + node.z * cosY;
        const y2 = node.y * cosX - z1 * sinX;
        const z2 = node.y * sinX + z1 * cosX;
        const perspective = cameraZ / Math.max(0.85, cameraZ - z2);
        return {
          x: centerX + x1 * scale * perspective,
          y: centerY + y2 * scale * perspective,
          depth: perspective,
          radius: node.radius * perspective,
          cyan: node.cyan,
        };
      });

      // Connecting glowing lines establishing links progressively
      ctx.lineWidth = 1;
      for (let i = 0; i < topology.edges.length; i += 1) {
        const edge = topology.edges[i];
        if (revealProgress < edge.threshold) continue;
        const edgeProgress = Math.min(1, (revealProgress - edge.threshold) / 0.35);
        const a = projected[edge.a];
        const b = projected[edge.b];
        const endX = a.x + (b.x - a.x) * edgeProgress;
        const endY = a.y + (b.y - a.y) * edgeProgress;
        const alpha = Math.max(0.08, Math.min(0.32, ((a.depth + b.depth) * 0.5 - 0.65) * 0.35));

        ctx.strokeStyle = `rgba(59, 130, 246, ${(alpha * edgeProgress).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      }

      // Flowing data signals across connected edges
      if (!prefersReducedMotion) {
        for (let i = 0; i < topology.signals.length; i += 1) {
          const signal = topology.signals[i];
          const edge = topology.edges[signal.edgeIndex];
          if (!edge || revealProgress < edge.threshold + 0.25) continue;
          const a = projected[edge.a];
          const b = projected[edge.b];
          const t = (signal.offset + elapsedSec * signal.speed) % 1;
          ctx.fillStyle = signal.cyan ? 'rgba(6, 182, 212, 0.92)' : 'rgba(96, 165, 250, 0.92)';
          ctx.beginPath();
          ctx.arc(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, 2.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Network nodes
      for (let i = 0; i < projected.length; i += 1) {
        const node = projected[i];
        const alpha = Math.max(0.22, Math.min(0.88, (node.depth - 0.6) * 0.85)) * revealProgress;
        ctx.fillStyle = node.cyan
          ? `rgba(6, 182, 212, ${alpha.toFixed(2)})`
          : `rgba(59, 130, 246, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, Math.max(1.2, node.radius), 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    drawFrame(startTime);

    return () => {
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      resizeObserver?.disconnect();
    };
  }, [prefersReducedMotion]);

  return (
    <motion.div
      ref={containerRef}
      data-testid="intro-loader"
      role="status"
      aria-live="polite"
      aria-label={t('Initializing NETPULSE Network Observatory')}
      initial={{ opacity: 1, scale: 1 }}
      animate={{
        opacity: exiting ? 0 : 1,
        scale: exiting && !prefersReducedMotion ? 1.02 : 1,
      }}
      transition={{ duration: prefersReducedMotion ? 0.05 : 0.42, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-[#07080A] px-6 text-[#F8FAFC] ${
        exiting ? 'pointer-events-none' : ''
      }`}
    >
      {/* Atmospheric Observatory Radial Glow & Architectural Grid */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(59,130,246,0.18),transparent_56%),radial-gradient(circle_at_50%_58%,rgba(6,182,212,0.10),transparent_48%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06] bg-[linear-gradient(to_right,#3B82F6_1px,transparent_1px),linear-gradient(to_bottom,#3B82F6_1px,transparent_1px)] bg-[size:64px_64px] [mask-image:radial-gradient(ellipse_at_center,black_25%,transparent_75%)]"
      />

      {/* Interactive-quality Topology Canvas (with fallback SVG reticle if Canvas unavailable) */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full"
      />

      {/* Centerpiece Observatory Optical Reticle & Brand Sequence */}
      <div className="relative z-10 flex max-w-md flex-col items-center text-center">
        {/* Precision SVG Telemetry Aperture + NETPULSE Waveform Mark */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 0.88 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="relative flex h-28 w-28 sm:h-32 sm:w-32 items-center justify-center"
        >
          <svg
            viewBox="0 0 120 120"
            className="absolute inset-0 h-full w-full"
            aria-hidden="true"
          >
            {/* Outer Orbital Ring */}
            <motion.circle
              cx="60"
              cy="60"
              r="54"
              fill="none"
              stroke="rgba(59, 130, 246, 0.28)"
              strokeWidth="1"
              strokeDasharray="18 8 4 8"
              animate={prefersReducedMotion ? undefined : { rotate: 360 }}
              transition={
                prefersReducedMotion
                  ? undefined
                  : { duration: 12, repeat: Infinity, ease: 'linear' }
              }
              style={{ transformOrigin: '60px 60px' }}
            />
            {/* Inner Cyan Telemetry Arc */}
            <motion.circle
              cx="60"
              cy="60"
              r="42"
              fill="none"
              stroke="rgba(6, 182, 212, 0.45)"
              strokeWidth="1.25"
              strokeDasharray="48 160"
              strokeLinecap="round"
              animate={prefersReducedMotion ? undefined : { rotate: -360 }}
              transition={
                prefersReducedMotion
                  ? undefined
                  : { duration: 7, repeat: Infinity, ease: 'linear' }
              }
              style={{ transformOrigin: '60px 60px' }}
            />
            {/* Cardinal Calibration Nodes */}
            <circle cx="60" cy="6" r="2.2" fill="#06B6D4" />
            <circle cx="114" cy="60" r="2.2" fill="#3B82F6" />
            <circle cx="60" cy="114" r="2.2" fill="#06B6D4" />
            <circle cx="6" cy="60" r="2.2" fill="#3B82F6" />
          </svg>

          {/* NETPULSE Core Mark */}
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl border border-[#3B82F6]/45 bg-[#0E1015]/95 shadow-[0_0_32px_rgba(59,130,246,0.28)]">
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <motion.path
                d="M4 13H7.5L10 7.5L13.5 16.5L16 11.5H20"
                stroke="#06B6D4"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.75,
                  delay: prefersReducedMotion ? 0 : 0.15,
                  ease: [0.16, 1, 0.3, 1],
                }}
              />
            </svg>
          </div>
        </motion.div>

        {/* Brand Wordmark */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.45,
            delay: prefersReducedMotion ? 0 : 0.18,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="mt-7 font-display text-3xl sm:text-5xl font-bold tracking-[0.22em] text-[#F8FAFC]"
        >
          NETPULSE
        </motion.div>

        {/* Primary Observatory Status */}
        <motion.p
          initial={prefersReducedMotion ? { opacity: 1, y: 0 } : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.4,
            delay: prefersReducedMotion ? 0 : 0.32,
            ease: [0.16, 1, 0.3, 1],
          }}
          className="mt-3 font-mono text-[11px] sm:text-xs font-semibold tracking-[0.24em] text-[#06B6D4]"
        >
          {t('INITIALIZING NETWORK OBSERVATORY')}
        </motion.p>

        {/* Continuous Calibrated Signal Sweep Track (No fabricated percentages) */}
        <div
          aria-hidden="true"
          className="relative mt-6 h-[2px] w-56 sm:w-64 overflow-hidden rounded-full bg-slate-800/90"
        >
          {prefersReducedMotion ? (
            <div className="h-full w-full bg-gradient-to-r from-[#2563EB] via-[#3B82F6] to-[#06B6D4]" />
          ) : (
            <motion.div
              initial={{ x: '-65%' }}
              animate={{ x: '165%' }}
              transition={{
                duration: 1.15,
                repeat: Infinity,
                ease: [0.4, 0, 0.2, 1],
              }}
              className="h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#3B82F6] to-[#06B6D4] shadow-[0_0_12px_rgba(6,182,212,0.75)]"
            />
          )}
        </div>

        {/* Supporting Telemetry Line */}
        <motion.p
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.4,
            delay: prefersReducedMotion ? 0 : 0.45,
          }}
          className="mt-4 text-xs sm:text-sm text-[#94A3B8]"
        >
          {t('Establishing secure interface connections...')}
        </motion.p>
      </div>

      <span className="sr-only">
        {t('NETPULSE Network Observatory is initializing interface connections.')}
      </span>
    </motion.div>
  );
}
