import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchServerHealth } from '../services/apiClient.js';

export function useServerHealth() {
  const [health, setHealth] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const abortControllerRef = useRef(null);

  const checkHealth = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const result = await fetchServerHealth(controller.signal);
      setHealth(result);
      return result;
    } catch (err) {
      if (err?.name === 'AbortError') {
        return null;
      }
      const message = err?.message || 'Unable to reach NETPULSE backend server.';
      setError(message);
      return null;
    } finally {
      if (abortControllerRef.current === controller) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    abortControllerRef.current = controller;

    fetchServerHealth(controller.signal)
      .then((result) => {
        setHealth(result);
        setError(null);
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setError(err?.message || 'Unable to reach NETPULSE backend server.');
        }
      })
      .finally(() => {
        if (abortControllerRef.current === controller) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, []);

  return { health, loading, error, checkHealth };
}
