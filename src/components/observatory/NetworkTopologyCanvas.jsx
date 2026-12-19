import { memo, useEffect, useRef } from 'react';

/**
 * Original 3D-projected network topology visualization rendered on a lightweight
 * HTML5 Canvas with pointer parallax, flowing electric-blue/cyan data pulses,
 * mobile node reduction, and full prefers-reduced-motion compliance.
 */

function createTopologyGeometry(variant, compact) {
  const nodes = [];
  const edges = [];

  if (variant === 'about') {
    // Layered orbital planes for the About technical exhibition hero
    const ringCounts = compact ? [6, 10] : [8, 14, 10];
    const ringRadii = compact ? [0.42, 0.82] : [0.34, 0.68, 0.96];
    const ringY = compact ? [-0.18, 0.16] : [-0.34, 0.02, 0.34];

    ringCounts.forEach((count, layerIdx) => {
      const startIndex = nodes.length;
      for (let i = 0; i < count; i += 1) {
        const angle = (i / count) * Math.PI * 2 + layerIdx * 0.4;
        const r = ringRadii[layerIdx];
        nodes.push({
          x: Math.cos(angle) * r,
          y: ringY[layerIdx] + Math.sin(angle * 2) * 0.06,
          z: Math.sin(angle) * r,
          layer: layerIdx,
          radius: layerIdx === 0 ? 3.2 : 2.2,
          accent: i % 3 === 0 ? 'cyan' : 'blue',
        });
      }

      for (let i = 0; i < count; i += 1) {
        const a = startIndex + i;
        const b = startIndex + ((i + 1) % count);
        edges.push([a, b]);
        if (layerIdx > 0) {
          const prevCount = ringCounts[layerIdx - 1];
          const prevStart = startIndex - prevCount;
          const mapped = prevStart + (i % prevCount);
          edges.push([a, mapped]);
        }
      }
    });
  } else if (variant === 'closing') {
    // Subtle wide constellation horizon mesh for closing CTA
    const cols = compact ? 6 : 10;
    const rows = compact ? 3 : 4;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const nx = (c / (cols - 1)) * 2 - 1;
        const nz = (r / (rows - 1)) * 1.4 - 0.7;
        const ny = Math.sin(nx * 2.1 + r * 0.9) * 0.18;
        nodes.push({
          x: nx * 1.15,
          y: ny,
          z: nz,
          layer: r,
          radius: 2,
          accent: (r + c) % 3 === 0 ? 'cyan' : 'blue',
        });
      }
    }
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        const idx = r * cols + c;
        if (c < cols - 1) edges.push([idx, idx + 1]);
        if (r < rows - 1) edges.push([idx, idx + cols]);
      }
    }
  } else {
    // Default 'hero': Asymmetric 3D observatory network lattice with depth clusters
    const count = compact ? 22 : 40;
    for (let i = 0; i < count; i += 1) {
      // Deterministic Fibonacci-like spatial distribution (no random jitter on re-mount)
      const t = i / count;
      const phi = Math.acos(1 - 2 * ((i + 0.5) / count));
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const spread = 0.55 + 0.5 * ((i % 5) / 4);
      const x = Math.sin(phi) * Math.cos(theta) * spread * 1.15;
      const y = Math.cos(phi) * spread * 0.72;
      const z = Math.sin(phi) * Math.sin(theta) * spread;
      nodes.push({
        x,
        y,
        z,
        layer: i % 3,
        radius: i % 6 === 0 ? 3.4 : 2.1,
        accent: t > 0.58 || i % 4 === 0 ? 'cyan' : 'blue',
      });
    }

    for (let i = 0; i < nodes.length; i += 1) {
      let links = 0;
      for (let j = i + 1; j < nodes.length && links < 3; j += 1) {
        const dx = nodes[i].x - nodes[j].x;
        const dy = nodes[i].y - nodes[j].y;
        const dz = nodes[i].z - nodes[j].z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < (compact ? 0.85 : 0.72)) {
          edges.push([i, j]);
          links += 1;
        }
      }
    }
  }

  // Deterministic signal packets flowing along selected edges
  const pulseCount = Math.min(edges.length, compact ? 10 : 22);
  const pulses = Array.from({ length: pulseCount }, (_, idx) => ({
    edgeIndex: Math.floor((idx / Math.max(1, pulseCount)) * edges.length),
    offset: (idx * 0.37) % 1,
    speed: 0.14 + (idx % 5) * 0.035,
    cyan: idx % 2 === 0,
  }));

  return { nodes, edges, pulses };
}

export const NetworkTopologyCanvas = memo(function NetworkTopologyCanvas({
  variant = 'hero',
  className = '',
  ariaLabel = 'Interactive abstract network topology visualization',
}) {
  const containerRef = useRef(null);
  const canvasRef = useRef(null);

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

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = container.clientWidth || 640;
    let height = container.clientHeight || 420;
    let compact = width < 640;
    let geometry = createTopologyGeometry(variant, compact);

    const resize = () => {
      const nextWidth = container.clientWidth || 640;
      const nextHeight = container.clientHeight || 420;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      width = nextWidth;
      height = nextHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const nextCompact = width < 640;
      if (nextCompact !== compact) {
        compact = nextCompact;
        geometry = createTopologyGeometry(variant, compact);
      }
    };

    resize();

    const pointer = { targetX: 0, targetY: 0, x: 0, y: 0 };
    const onPointerMove = (event) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((event.clientY - rect.top) / rect.height) * 2 - 1;
      pointer.targetX = Math.max(-1, Math.min(1, nx));
      pointer.targetY = Math.max(-1, Math.min(1, ny));
    };

    const onPointerLeave = () => {
      pointer.targetX = 0;
      pointer.targetY = 0;
    };

    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave, { passive: true });

    let resizeObserver = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(resize);
      resizeObserver.observe(container);
    }

    let rafId = null;
    let isDisposed = false;
    let isInViewport = true;
    let isTabVisible = typeof document === 'undefined' ? true : !document.hidden;
    const startTime = performance.now();

    const shouldAnimate = () => !reducedMotion && isInViewport && isTabVisible && !isDisposed;

    const scheduleNextFrame = () => {
      if (rafId === null && shouldAnimate() && typeof window.requestAnimationFrame === 'function') {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const stopScheduledFrame = () => {
      if (rafId !== null && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      rafId = null;
    };

    function drawFrame(now) {
      rafId = null;
      const elapsedSec = (now - startTime) / 1000;
      pointer.x += (pointer.targetX - pointer.x) * 0.06;
      pointer.y += (pointer.targetY - pointer.y) * 0.06;

      ctx.clearRect(0, 0, width, height);

      const isDark =
        typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

      const baseYaw = reducedMotion ? 0.35 : elapsedSec * (variant === 'closing' ? 0.08 : 0.14);
      const yaw = baseYaw + pointer.x * 0.38;
      const pitch = (variant === 'closing' ? 0.32 : 0.18) + pointer.y * 0.24;

      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const cosX = Math.cos(pitch);
      const sinX = Math.sin(pitch);

      const scale = Math.min(width, height) * (variant === 'closing' ? 0.52 : 0.44);
      const centerX = width * 0.5;
      const centerY = height * 0.5;
      const cameraZ = 2.75;

      // Project all 3D nodes
      const projected = geometry.nodes.map((node) => {
        const x1 = node.x * cosY - node.z * sinY;
        const z1 = node.x * sinY + node.z * cosY;
        const y2 = node.y * cosX - z1 * sinX;
        const z2 = node.y * sinX + z1 * cosX;

        const perspective = cameraZ / Math.max(0.8, cameraZ - z2);
        return {
          x: centerX + x1 * scale * perspective,
          y: centerY + y2 * scale * perspective,
          depth: perspective,
          z: z2,
          radius: node.radius * perspective,
          accent: node.accent,
        };
      });

      // Draw atmospheric radial depth glow
      if (typeof ctx.createRadialGradient === 'function') {
        const glow = ctx.createRadialGradient(
          centerX + pointer.x * 32,
          centerY + pointer.y * 24,
          10,
          centerX,
          centerY,
          Math.max(width, height) * 0.52
        );
        glow.addColorStop(0, isDark ? 'rgba(59, 130, 246, 0.14)' : 'rgba(37, 99, 235, 0.09)');
        glow.addColorStop(0.55, isDark ? 'rgba(6, 182, 212, 0.05)' : 'rgba(6, 182, 212, 0.04)');
        glow.addColorStop(1, 'rgba(7, 8, 10, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, width, height);
      }

      // Draw network edges with depth-attenuated opacity
      ctx.lineWidth = 1;
      for (let i = 0; i < geometry.edges.length; i += 1) {
        const [aIdx, bIdx] = geometry.edges[i];
        const a = projected[aIdx];
        const b = projected[bIdx];
        const avgDepth = (a.depth + b.depth) * 0.5;
        const alpha = Math.max(0.06, Math.min(0.32, (avgDepth - 0.65) * 0.36));

        ctx.strokeStyle = isDark
          ? `rgba(59, 130, 246, ${alpha.toFixed(3)})`
          : `rgba(37, 99, 235, ${(alpha * 0.85).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Draw flowing signal packets along active edges
      if (!reducedMotion) {
        for (let i = 0; i < geometry.pulses.length; i += 1) {
          const pulse = geometry.pulses[i];
          const edge = geometry.edges[pulse.edgeIndex];
          if (!edge) continue;
          const a = projected[edge[0]];
          const b = projected[edge[1]];
          const progress = (pulse.offset + elapsedSec * pulse.speed) % 1;
          const px = a.x + (b.x - a.x) * progress;
          const py = a.y + (b.y - a.y) * progress;

          ctx.fillStyle = pulse.cyan
            ? isDark
              ? 'rgba(6, 182, 212, 0.92)'
              : 'rgba(8, 145, 178, 0.85)'
            : isDark
              ? 'rgba(96, 165, 250, 0.92)'
              : 'rgba(37, 99, 235, 0.85)';
          ctx.beginPath();
          ctx.arc(px, py, 2.3, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Draw projected network nodes
      for (let i = 0; i < projected.length; i += 1) {
        const node = projected[i];
        const alpha = Math.max(0.25, Math.min(0.95, (node.depth - 0.55) * 0.9));

        ctx.fillStyle =
          node.accent === 'cyan'
            ? isDark
              ? `rgba(6, 182, 212, ${alpha.toFixed(2)})`
              : `rgba(8, 145, 178, ${alpha.toFixed(2)})`
            : isDark
              ? `rgba(59, 130, 246, ${alpha.toFixed(2)})`
              : `rgba(37, 99, 235, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(node.x, node.y, Math.max(1.4, node.radius), 0, Math.PI * 2);
        ctx.fill();
      }

      scheduleNextFrame();
    }

    let intersectionObserver = null;
    if (typeof IntersectionObserver !== 'undefined') {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          isInViewport = entry ? entry.isIntersecting : true;
          if (shouldAnimate()) {
            scheduleNextFrame();
          } else {
            stopScheduledFrame();
          }
        },
        { threshold: 0.01 }
      );
      intersectionObserver.observe(container);
    }

    const onVisibilityChange = () => {
      isTabVisible = !document.hidden;
      if (shouldAnimate()) {
        scheduleNextFrame();
      } else {
        stopScheduledFrame();
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    drawFrame(startTime);

    return () => {
      isDisposed = true;
      stopScheduledFrame();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      intersectionObserver?.disconnect();
      resizeObserver?.disconnect();
    };
  }, [variant]);

  return (
    <div
      ref={containerRef}
      data-testid={`network-topology-${variant}`}
      className={`relative h-full w-full overflow-hidden ${className}`}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={ariaLabel}
        className="block h-full w-full"
      />
    </div>
  );
});
