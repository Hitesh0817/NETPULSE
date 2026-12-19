export function createGracefulShutdown({
  httpServer,
  disconnectDatabase,
  abortActiveTransfers,
  onShuttingDown,
  onBeforeClose,
  shutdownTimeoutMs = 10_000,
  exit = (code) => process.exit(code),
  logger = console,
}) {
  let shutdownPromise = null;

  return function shutdown(signal = 'SIGTERM') {
    if (shutdownPromise) {
      return shutdownPromise;
    }

    shutdownPromise = (async () => {
      logger.log(`[NETPULSE] Received ${signal}. Shutting down gracefully...`);

      if (typeof onShuttingDown === 'function') {
        try {
          onShuttingDown(true);
        } catch {
          // Continue shutdown even if state hook throws
        }
      }

      if (typeof httpServer?.closeIdleConnections === 'function') {
        try {
          httpServer.closeIdleConnections();
        } catch {
          // Ignore optional idle socket cleanup errors
        }
      }

      let forceTimer = null;
      const closeServerPromise = new Promise((resolve) => {
        if (!httpServer || typeof httpServer.close !== 'function') {
          resolve();
          return;
        }

        let settled = false;
        const finishClose = () => {
          if (settled) return;
          settled = true;
          if (forceTimer) {
            clearTimeout(forceTimer);
            forceTimer = null;
          }
          resolve();
        };

        forceTimer = setTimeout(() => {
          logger.warn(
            `[NETPULSE] Shutdown grace window (${shutdownTimeoutMs} ms) elapsed; terminating remaining connections.`
          );
          if (typeof abortActiveTransfers === 'function') {
            try {
              abortActiveTransfers();
            } catch {
              // Ignore transfer abort errors during forced shutdown
            }
          }
          if (typeof httpServer.closeAllConnections === 'function') {
            try {
              httpServer.closeAllConnections();
            } catch {
              // Ignore connection termination errors
            }
          }
          finishClose();
        }, shutdownTimeoutMs);

        if (typeof forceTimer.unref === 'function') {
          forceTimer.unref();
        }

        try {
          httpServer.close(() => {
            finishClose();
          });
        } catch {
          finishClose();
        }
      });

      await closeServerPromise;

      if (typeof abortActiveTransfers === 'function') {
        try {
          abortActiveTransfers();
        } catch {
          // Ignore cleanup errors
        }
      }

      if (typeof onBeforeClose === 'function') {
        try {
          await onBeforeClose();
        } catch (error) {
          logger.warn('[NETPULSE] Auxiliary server cleanup warning:', error?.message || error);
        }
      }

      let exitCode = 0;
      if (typeof disconnectDatabase === 'function') {
        try {
          await disconnectDatabase();
        } catch (error) {
          exitCode = 1;
          logger.error('[NETPULSE] Error closing MongoDB connection:', error?.message || error);
        }
      }

      exit(exitCode);
      return exitCode;
    })();

    return shutdownPromise;
  };
}
