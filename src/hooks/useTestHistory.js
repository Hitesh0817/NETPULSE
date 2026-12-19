import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildResultSubmissionPayload,
  clearAllTestResults,
  deleteTestResult,
  fetchTestResults,
  saveTestResult,
} from '../services/resultsApi.js';

const GUEST_STORAGE_KEY = 'netpulse-guest-temporary-history-v1';
const MAX_GUEST_RECORDS = 100;

function readGuestHistory() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(GUEST_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeGuestHistory(records) {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(
      GUEST_STORAGE_KEY,
      JSON.stringify(records.slice(0, MAX_GUEST_RECORDS))
    );
  } catch {
    // Ignore restricted sessionStorage errors
  }
}

export function useTestHistory() {
  const [records, setRecords] = useState([]);
  const [analyticsRecords, setAnalyticsRecords] = useState([]);
  const [storageMode, setStorageMode] = useState('loading'); // 'loading' | 'mongodb' | 'guest-temporary'
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    totalCount: 0,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [error, setError] = useState(null);
  const [saveStatus, setSaveStatus] = useState({
    state: 'idle', // 'idle' | 'saving' | 'saved' | 'guest-temporary' | 'error'
    message: null,
    persistent: false,
    testId: null,
  });

  const submittedTestIdsRef = useRef(new Set());
  const inFlightTestIdsRef = useRef(new Set());

  const applyGuestPage = useCallback((allGuestRecords, targetPage, targetLimit) => {
    const sorted = [...allGuestRecords].sort(
      (a, b) => new Date(b.testedAt).getTime() - new Date(a.testedAt).getTime()
    );
    const totalCount = sorted.length;
    const totalPages = totalCount === 0 ? 1 : Math.ceil(totalCount / targetLimit);
    const safePage = Math.min(Math.max(1, targetPage), totalPages);
    const start = (safePage - 1) * targetLimit;
    const paged = sorted.slice(start, start + targetLimit);

    setStorageMode('guest-temporary');
    setRecords(paged);
    setAnalyticsRecords(sorted);
    setPage(safePage);
    setPagination({
      page: safePage,
      limit: targetLimit,
      totalCount,
      totalPages,
      hasNextPage: safePage < totalPages,
      hasPrevPage: safePage > 1,
    });
  }, []);

  const fetchHistoryWindow = useCallback(async ({ targetPage, targetLimit }) => {
    const pageResponse = await fetchTestResults({ page: targetPage, limit: targetLimit });
    const pageData = pageResponse.data || [];
    const totalCount = pageResponse.pagination?.totalCount ?? pageData.length;

    let analyticsData = pageData;
    if (totalCount > targetLimit || targetPage > 1) {
      const analyticsResponse = await fetchTestResults({ page: 1, limit: 100 });
      analyticsData = analyticsResponse.data || pageData;
    }

    return { pageResponse, analyticsData };
  }, []);

  const loadHistory = useCallback(
    async ({ targetPage = page, targetLimit = limit } = {}) => {
      setLoading(true);
      setError(null);

      try {
        const { pageResponse, analyticsData } = await fetchHistoryWindow({
          targetPage,
          targetLimit,
        });

        setStorageMode('mongodb');
        setRecords(pageResponse.data || []);
        setAnalyticsRecords(analyticsData);
        setPage(pageResponse.pagination?.page ?? targetPage);
        setLimit(pageResponse.pagination?.limit ?? targetLimit);
        setPagination(
          pageResponse.pagination || {
            page: targetPage,
            limit: targetLimit,
            totalCount: (pageResponse.data || []).length,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          }
        );
      } catch (err) {
        if (err?.code === 'DATABASE_UNAVAILABLE' || err?.status === 503) {
          const guestRecords = readGuestHistory();
          applyGuestPage(guestRecords, targetPage, targetLimit);
          setError(null);
        } else {
          setError(err?.message || 'Unable to load test history.');
        }
      } finally {
        setLoading(false);
      }
    },
    [applyGuestPage, fetchHistoryWindow, limit, page]
  );

  useEffect(() => {
    let active = true;

    fetchHistoryWindow({ targetPage: 1, targetLimit: 10 })
      .then(({ pageResponse, analyticsData }) => {
        if (!active) return;
        setStorageMode('mongodb');
        setRecords(pageResponse.data || []);
        setAnalyticsRecords(analyticsData);
        setPage(pageResponse.pagination?.page ?? 1);
        setLimit(pageResponse.pagination?.limit ?? 10);
        setPagination(
          pageResponse.pagination || {
            page: 1,
            limit: 10,
            totalCount: (pageResponse.data || []).length,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          }
        );
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err?.code === 'DATABASE_UNAVAILABLE' || err?.status === 503) {
          applyGuestPage(readGuestHistory(), 1, 10);
          setError(null);
        } else {
          setError(err?.message || 'Unable to load test history.');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [applyGuestPage, fetchHistoryWindow]);

  const saveCompletedResult = useCallback(
    async (engineResult) => {
      if (!engineResult || !engineResult.testId) {
        return null;
      }

      const { testId } = engineResult;
      // Strict duplicate-submission guard
      if (submittedTestIdsRef.current.has(testId) || inFlightTestIdsRef.current.has(testId)) {
        return null;
      }

      inFlightTestIdsRef.current.add(testId);
      setSaveStatus({
        state: 'saving',
        message: 'Saving completed test result to MongoDB...',
        persistent: false,
        testId,
      });

      const payload = buildResultSubmissionPayload(engineResult);

      try {
        const response = await saveTestResult(payload);
        submittedTestIdsRef.current.add(testId);

        setSaveStatus({
          state: 'saved',
          message: response.duplicate
            ? 'Result already recorded in persistent MongoDB history.'
            : 'Saved to persistent MongoDB history.',
          persistent: true,
          testId,
        });

        await loadHistory({ targetPage: 1, targetLimit: limit });
        return response.data;
      } catch (err) {
        if (err?.code === 'DATABASE_UNAVAILABLE' || err?.status === 503) {
          // Honest guest-mode temporary session fallback (never pretends to be persisted in MongoDB)
          const existingGuest = readGuestHistory();
          const alreadyExists = existingGuest.some((item) => item.testId === testId);
          const localRecord = {
            ...payload,
            id: `guest-${testId}`,
            temporary: true,
          };
          const updatedGuest = alreadyExists ? existingGuest : [localRecord, ...existingGuest];
          writeGuestHistory(updatedGuest);
          submittedTestIdsRef.current.add(testId);
          applyGuestPage(updatedGuest, 1, limit);

          setSaveStatus({
            state: 'guest-temporary',
            message:
              'MongoDB is not connected — result kept only in temporary browser session history (not permanently saved).',
            persistent: false,
            testId,
          });
          return localRecord;
        }

        const reason = err?.message || 'Unexpected error.';
        setSaveStatus({
          state: 'error',
          message: `Failed to save result: ${reason}`,
          messageTemplate: 'Failed to save result: {reason}',
          messageVars: { reason },
          persistent: false,
          testId,
        });
        return null;
      } finally {
        inFlightTestIdsRef.current.delete(testId);
      }
    },
    [applyGuestPage, limit, loadHistory]
  );

  const deleteResult = useCallback(
    async (id) => {
      if (!id) return false;
      setMutating(true);
      setError(null);

      try {
        if (storageMode === 'guest-temporary') {
          const updated = readGuestHistory().filter((item) => item.id !== id);
          writeGuestHistory(updated);
          applyGuestPage(updated, page, limit);
          return true;
        }

        await deleteTestResult(id);
        const nextPage = records.length === 1 && page > 1 ? page - 1 : page;
        await loadHistory({ targetPage: nextPage, targetLimit: limit });
        return true;
      } catch (err) {
        setError(err?.message || 'Unable to delete test result.');
        return false;
      } finally {
        setMutating(false);
      }
    },
    [applyGuestPage, limit, loadHistory, page, records.length, storageMode]
  );

  const clearHistory = useCallback(async () => {
    setMutating(true);
    setError(null);

    try {
      if (storageMode === 'guest-temporary') {
        writeGuestHistory([]);
        applyGuestPage([], 1, limit);
        return true;
      }

      await clearAllTestResults();
      await loadHistory({ targetPage: 1, targetLimit: limit });
      return true;
    } catch (err) {
      setError(err?.message || 'Unable to clear test history.');
      return false;
    } finally {
      setMutating(false);
    }
  }, [applyGuestPage, limit, loadHistory, storageMode]);

  const goToPage = useCallback(
    (nextPage) => {
      if (storageMode === 'guest-temporary') {
        applyGuestPage(readGuestHistory(), nextPage, limit);
      } else {
        loadHistory({ targetPage: nextPage, targetLimit: limit });
      }
    },
    [applyGuestPage, limit, loadHistory, storageMode]
  );

  const changeLimit = useCallback(
    (nextLimit) => {
      setLimit(nextLimit);
      if (storageMode === 'guest-temporary') {
        applyGuestPage(readGuestHistory(), 1, nextLimit);
      } else {
        loadHistory({ targetPage: 1, targetLimit: nextLimit });
      }
    },
    [applyGuestPage, loadHistory, storageMode]
  );

  const resetSaveStatus = useCallback(() => {
    setSaveStatus({ state: 'idle', message: null, persistent: false, testId: null });
  }, []);

  return useMemo(
    () => ({
      records,
      analyticsRecords,
      storageMode,
      isPersistent: storageMode === 'mongodb',
      pagination,
      loading,
      mutating,
      error,
      saveStatus,
      loadHistory,
      saveCompletedResult,
      deleteResult,
      clearHistory,
      goToPage,
      changeLimit,
      resetSaveStatus,
    }),
    [
      analyticsRecords,
      changeLimit,
      clearHistory,
      deleteResult,
      error,
      goToPage,
      loadHistory,
      loading,
      mutating,
      pagination,
      records,
      resetSaveStatus,
      saveCompletedResult,
      saveStatus,
      storageMode,
    ]
  );
}
