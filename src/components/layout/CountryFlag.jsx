import { memo, useEffect, useState } from 'react';
import usFlagUrl from 'flag-icons/flags/4x3/us.svg?url';

const flagImporters = import.meta.glob(
  ['/node_modules/flag-icons/flags/4x3/*.svg', '!/node_modules/flag-icons/flags/4x3/us.svg'],
  {
    query: '?url',
    import: 'default',
  }
);

const resolvedFlagCache = new Map([['us', usFlagUrl]]);
const inflightFlagLoads = new Map();

function loadFlagUrl(code) {
  if (resolvedFlagCache.has(code)) {
    return Promise.resolve(resolvedFlagCache.get(code));
  }
  const key = `/node_modules/flag-icons/flags/4x3/${code}.svg`;
  const importer = flagImporters[key];
  if (typeof importer !== 'function') {
    return Promise.resolve(null);
  }
  if (inflightFlagLoads.has(code)) {
    return inflightFlagLoads.get(code);
  }
  const promise = Promise.resolve(importer())
    .then((url) => {
      const resolved = typeof url === 'string' && url ? url : null;
      resolvedFlagCache.set(code, resolved);
      return resolved;
    })
    .catch(() => null)
    .finally(() => {
      inflightFlagLoads.delete(code);
    });
  inflightFlagLoads.set(code, promise);
  return promise;
}

export const CountryFlag = memo(function CountryFlag({
  flagCode = 'un',
  flag = '🇺🇳',
  label = '',
  size = 'md',
  className = '',
}) {
  const normalized = String(flagCode || 'un')
    .trim()
    .toLowerCase();
  const isKnownSvgFlag = /^[a-z]{2}(?:-[a-z]{2,3})?$/.test(normalized);
  const [svgUrl, setSvgUrl] = useState(() =>
    isKnownSvgFlag ? (resolvedFlagCache.get(normalized) ?? null) : null
  );

  useEffect(() => {
    if (!isKnownSvgFlag) {
      setSvgUrl(null);
      return undefined;
    }

    const cached = resolvedFlagCache.get(normalized);
    if (cached !== undefined) {
      setSvgUrl(cached);
      return undefined;
    }

    let cancelled = false;
    loadFlagUrl(normalized).then((url) => {
      if (!cancelled) {
        setSvgUrl(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [isKnownSvgFlag, normalized]);

  const sizeClass =
    size === 'sm'
      ? 'h-[13px] w-[18px]'
      : size === 'lg'
        ? 'h-[18px] w-6'
        : 'h-[15px] w-5';

  if (isKnownSvgFlag) {
    return (
      <span
        aria-hidden="true"
        title={label || undefined}
        data-testid="language-flag"
        data-flag-code={normalized}
        data-flag-emoji={flag}
        className={`fi fi-${normalized} relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-slate-200/70 dark:bg-slate-800/80 leading-none ring-1 ring-black/10 dark:ring-white/15 shadow-[0_1px_2px_rgba(0,0,0,0.2)] ${sizeClass} ${className}`}
      >
        {svgUrl ? (
          <img
            src={svgUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-[11px] leading-none">{flag}</span>
        )}
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      title={label || undefined}
      data-testid="language-flag"
      data-flag-code={normalized}
      data-flag-emoji={flag}
      className={`inline-flex shrink-0 items-center justify-center leading-none ${sizeClass} ${className}`}
    >
      {flag}
    </span>
  );
});
