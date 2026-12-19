import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchConfiguredServers, selectTestServer } from '../engine/index.js';

export function useServerSelection() {
  const [manifest, setManifest] = useState(null);
  const [servers, setServers] = useState([]);
  const [selectionMode, setSelectionMode] = useState('auto');
  const [selectedServer, setSelectedServer] = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [probing, setProbing] = useState(false);
  const [error, setError] = useState(null);

  const abortRef = useRef(null);
  const selectionModeRef = useRef('auto');
  const selectedIdRef = useRef(null);

  const cancelActive = useCallback(() => {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, []);

  const runSelection = useCallback(
    async ({ serverList, mode, manualServerId, signal }) => {
      setProbing(true);
      try {
        const selection = await selectTestServer({
          servers: serverList,
          mode,
          manualServerId,
          probeLatency: true,
          probeOptions: {
            samplesCount: 3,
            warmupCount: 1,
            timeoutMs: 3500,
            intervalMs: 25,
          },
          signal,
        });

        setSelectionMode(selection.mode);
        selectionModeRef.current = selection.mode;
        setSelectedServer(selection.selectedServer);
        selectedIdRef.current = selection.selectedServer?.id || null;
        setCandidates(selection.candidates);
        setError(null);
        return selection;
      } catch (err) {
        if (err?.name === 'AbortError' || err?.code === 'TEST_CANCELLED') {
          return null;
        }
        // Fallback to first configured server without fabricating latency if probe fails
        const fallbackServer =
          (manualServerId && serverList.find((s) => s.id === manualServerId)) ||
          serverList.find((s) => s.isPrimary) ||
          serverList[0] ||
          null;
        if (fallbackServer) {
          setSelectedServer({
            ...fallbackServer,
            measuredLatencyMs: null,
            selectionMode: mode,
          });
          selectedIdRef.current = fallbackServer.id;
        }
        setError(err?.message || 'Unable to probe configured test servers.');
        return null;
      } finally {
        setProbing(false);
      }
    },
    []
  );

  const refreshServers = useCallback(
    async (overrideMode = null, overrideServerId = null) => {
      cancelActive();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setError(null);

      try {
        const fetchedManifest = await fetchConfiguredServers({
          signal: controller.signal,
        });

        setManifest(fetchedManifest);
        setServers(fetchedManifest.servers);

        const targetMode = overrideMode || selectionModeRef.current || 'auto';
        const targetManualId =
          overrideServerId ||
          (targetMode === 'manual' ? selectedIdRef.current : null) ||
          fetchedManifest.defaultServerId;

        return await runSelection({
          serverList: fetchedManifest.servers,
          mode: targetMode,
          manualServerId: targetManualId,
          signal: controller.signal,
        });
      } catch (err) {
        if (err?.name === 'AbortError' || err?.code === 'TEST_CANCELLED') {
          return null;
        }
        setError(err?.message || 'Unable to load configured test servers.');
        return null;
      } finally {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      }
    },
    [cancelActive, runSelection]
  );

  const setAutoMode = useCallback(async () => {
    if (servers.length === 0) {
      return refreshServers('auto', null);
    }
    cancelActive();
    const controller = new AbortController();
    abortRef.current = controller;
    return runSelection({
      serverList: servers,
      mode: 'auto',
      manualServerId: null,
      signal: controller.signal,
    });
  }, [cancelActive, refreshServers, runSelection, servers]);

  const selectManualServer = useCallback(
    async (serverId) => {
      if (!serverId) return null;
      if (servers.length === 0) {
        return refreshServers('manual', serverId);
      }
      cancelActive();
      const controller = new AbortController();
      abortRef.current = controller;
      return runSelection({
        serverList: servers,
        mode: 'manual',
        manualServerId: serverId,
        signal: controller.signal,
      });
    },
    [cancelActive, refreshServers, runSelection, servers]
  );

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;

    fetchConfiguredServers({ signal: controller.signal })
      .then((fetchedManifest) => {
        setManifest(fetchedManifest);
        setServers(fetchedManifest.servers);
        return runSelection({
          serverList: fetchedManifest.servers,
          mode: 'auto',
          manualServerId: null,
          signal: controller.signal,
        });
      })
      .catch((err) => {
        if (err?.name !== 'AbortError' && err?.code !== 'TEST_CANCELLED') {
          setError(err?.message || 'Unable to load configured test servers.');
        }
      })
      .finally(() => {
        if (abortRef.current === controller) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [runSelection]);

  return {
    manifest,
    servers,
    selectionMode,
    selectedServer,
    candidates,
    loading,
    probing,
    error,
    refreshServers,
    setAutoMode,
    selectManualServer,
  };
}
