import { useEffect, useState } from 'react';

function readBrowserNetworkInfo() {
  if (typeof navigator === 'undefined') {
    return {
      online: true,
      supported: false,
      effectiveType: null,
      downlinkEstimateMbps: null,
      rttEstimateMs: null,
      saveData: false,
    };
  }

  const connection =
    navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;

  return {
    online: navigator.onLine !== false,
    supported: Boolean(connection),
    effectiveType: connection?.effectiveType || null,
    downlinkEstimateMbps:
      typeof connection?.downlink === 'number' && Number.isFinite(connection.downlink)
        ? connection.downlink
        : null,
    rttEstimateMs:
      typeof connection?.rtt === 'number' && Number.isFinite(connection.rtt) ? connection.rtt : null,
    saveData: Boolean(connection?.saveData),
  };
}

/**
 * Reads browser-reported Network Information API values where supported.
 * Always clearly labeled in the UI as device-reported estimates, never measured throughput.
 */
export function useNetworkInfo() {
  const [networkInfo, setNetworkInfo] = useState(readBrowserNetworkInfo);

  useEffect(() => {
    const update = () => setNetworkInfo(readBrowserNetworkInfo());

    window.addEventListener('online', update);
    window.addEventListener('offline', update);

    const connection =
      navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
    if (connection && typeof connection.addEventListener === 'function') {
      connection.addEventListener('change', update);
    }

    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
      if (connection && typeof connection.removeEventListener === 'function') {
        connection.removeEventListener('change', update);
      }
    };
  }, []);

  return networkInfo;
}
