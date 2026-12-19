import { getDatabaseStatus } from '../config/database.js';
import { SpeedTestResult, serializeSpeedTestResult } from '../models/SpeedTestResult.js';
import { applyNoCacheHeaders } from '../middleware/security.js';
import {
  CLEAR_HISTORY_CONFIRMATION_TOKEN,
  isValidObjectId,
  validateCreateResultPayload,
  validatePaginationQuery,
} from '../validators/resultValidator.js';

const DEFAULT_DB_OPERATION_TIMEOUT_MS = 10_000;

function isTransientMongoError(error) {
  const name = error?.name || '';
  return (
    name === 'MongoNetworkError' ||
    name === 'MongoServerSelectionError' ||
    name === 'MongooseServerSelectionError' ||
    name === 'MongoNotConnectedError' ||
    name === 'MongoTopologyClosedError'
  );
}

function canRespond(res) {
  return !res.headersSent && !res.destroyed && !res.writableEnded;
}

async function withOperationTimeout(promise, timeoutMs, operationLabel) {
  const safePromise = Promise.resolve(promise);
  // Prevent late unhandled rejections if timeout fires before the underlying DB promise settles
  safePromise.catch(() => {});

  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`Database operation (${operationLabel}) timed out.`);
      err.code = 'DATABASE_TIMEOUT';
      err.statusCode = 504;
      reject(err);
    }, timeoutMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  });

  try {
    return await Promise.race([safePromise, timeoutPromise]);
  } finally {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  }
}

export function createResultsController(dependencies = {}) {
  const model = dependencies.model || SpeedTestResult;
  const checkDatabaseConnected =
    dependencies.isDatabaseConnected || (() => getDatabaseStatus().state === 'connected');
  const operationTimeoutMs =
    Number.isInteger(dependencies.operationTimeoutMs) && dependencies.operationTimeoutMs > 0
      ? dependencies.operationTimeoutMs
      : DEFAULT_DB_OPERATION_TIMEOUT_MS;

  function ensureDatabaseAvailable(res) {
    if (!checkDatabaseConnected()) {
      applyNoCacheHeaders(res);
      res.status(503).json({
        status: 'error',
        code: 'DATABASE_UNAVAILABLE',
        persistent: false,
        message:
          'MongoDB persistence is currently unavailable. Configure MONGODB_URI in server environment variables to enable persistent test history.',
      });
      return false;
    }
    return true;
  }

  function handleDatabaseError(error, res, next) {
    if (!canRespond(res)) {
      return;
    }

    if (error?.code === 'DATABASE_TIMEOUT') {
      res.status(504).json({
        status: 'error',
        code: 'DATABASE_TIMEOUT',
        persistent: false,
        message: 'Database request timed out. Please retry shortly.',
      });
      return;
    }

    if (isTransientMongoError(error)) {
      res.status(503).json({
        status: 'error',
        code: 'DATABASE_UNAVAILABLE',
        persistent: false,
        message: 'MongoDB persistence is temporarily unavailable. Please retry shortly.',
      });
      return;
    }

    next(error);
  }

  async function createResult(req, res, next) {
    applyNoCacheHeaders(res);
    if (!ensureDatabaseAvailable(res)) return;

    const validation = validateCreateResultPayload(req.body);
    if (!validation.valid) {
      res.status(400).json({
        status: 'error',
        code: 'VALIDATION_ERROR',
        message: validation.errors[0],
        errors: validation.errors,
      });
      return;
    }

    try {
      // Idempotent duplicate-save prevention using unique testId
      const existing = await withOperationTimeout(
        model.findOne({ testId: validation.data.testId }),
        operationTimeoutMs,
        'findOne'
      );
      if (!canRespond(res)) return;

      if (existing) {
        res.status(200).json({
          status: 'ok',
          persistent: true,
          duplicate: true,
          data: serializeSpeedTestResult(existing),
        });
        return;
      }

      const created = await withOperationTimeout(
        model.create(validation.data),
        operationTimeoutMs,
        'create'
      );
      if (!canRespond(res)) return;

      res.status(201).json({
        status: 'ok',
        persistent: true,
        duplicate: false,
        data: serializeSpeedTestResult(created),
      });
    } catch (error) {
      // Handle race-condition duplicate key gracefully
      if (error?.code === 11000 && validation.data.testId) {
        try {
          const existing = await withOperationTimeout(
            model.findOne({ testId: validation.data.testId }),
            operationTimeoutMs,
            'findOneDuplicateFallback'
          );
          if (!canRespond(res)) return;

          if (existing) {
            res.status(200).json({
              status: 'ok',
              persistent: true,
              duplicate: true,
              data: serializeSpeedTestResult(existing),
            });
            return;
          }
        } catch {
          // Fall through to database/centralized error handler
        }
      }
      handleDatabaseError(error, res, next);
    }
  }

  async function listResults(req, res, next) {
    applyNoCacheHeaders(res);
    if (!ensureDatabaseAvailable(res)) return;

    const pagination = validatePaginationQuery(req.query);
    if (!pagination.valid) {
      res.status(400).json({
        status: 'error',
        code: 'VALIDATION_ERROR',
        message: pagination.error,
      });
      return;
    }

    const { page, limit } = pagination;
    const skip = (page - 1) * limit;

    try {
      let findCursor = model.find({}).sort({ testedAt: -1, _id: -1 }).skip(skip).limit(limit);
      if (typeof findCursor?.lean === 'function') {
        findCursor = findCursor.lean();
      }

      const [docs, totalCount] = await withOperationTimeout(
        Promise.all([findCursor, model.countDocuments({})]),
        operationTimeoutMs,
        'listResults'
      );
      if (!canRespond(res)) return;

      const totalPages = totalCount === 0 ? 1 : Math.ceil(totalCount / limit);

      res.status(200).json({
        status: 'ok',
        persistent: true,
        data: docs.map(serializeSpeedTestResult),
        pagination: {
          page,
          limit,
          totalCount,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1,
        },
      });
    } catch (error) {
      handleDatabaseError(error, res, next);
    }
  }

  async function getResultById(req, res, next) {
    applyNoCacheHeaders(res);
    if (!ensureDatabaseAvailable(res)) return;

    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({
        status: 'error',
        code: 'INVALID_ID',
        message: 'Invalid test result identifier.',
      });
      return;
    }

    try {
      const doc = await withOperationTimeout(
        model.findById(id),
        operationTimeoutMs,
        'getResultById'
      );
      if (!canRespond(res)) return;

      if (!doc) {
        res.status(404).json({
          status: 'error',
          code: 'NOT_FOUND',
          message: 'Test result not found.',
        });
        return;
      }

      res.status(200).json({
        status: 'ok',
        persistent: true,
        data: serializeSpeedTestResult(doc),
      });
    } catch (error) {
      handleDatabaseError(error, res, next);
    }
  }

  async function deleteResultById(req, res, next) {
    applyNoCacheHeaders(res);
    if (!ensureDatabaseAvailable(res)) return;

    const { id } = req.params;
    if (!isValidObjectId(id)) {
      res.status(400).json({
        status: 'error',
        code: 'INVALID_ID',
        message: 'Invalid test result identifier.',
      });
      return;
    }

    try {
      const deleted = await withOperationTimeout(
        model.findByIdAndDelete(id),
        operationTimeoutMs,
        'deleteResultById'
      );
      if (!canRespond(res)) return;

      if (!deleted) {
        res.status(404).json({
          status: 'error',
          code: 'NOT_FOUND',
          message: 'Test result not found.',
        });
        return;
      }

      res.status(200).json({
        status: 'ok',
        persistent: true,
        deletedId: String(deleted._id ?? id),
      });
    } catch (error) {
      handleDatabaseError(error, res, next);
    }
  }

  async function clearAllResults(req, res, next) {
    applyNoCacheHeaders(res);
    if (!ensureDatabaseAvailable(res)) return;

    const headerToken = req.headers['x-confirm-clear'];
    const bodyToken = req.body?.confirm;

    if (
      headerToken !== CLEAR_HISTORY_CONFIRMATION_TOKEN &&
      bodyToken !== CLEAR_HISTORY_CONFIRMATION_TOKEN
    ) {
      res.status(400).json({
        status: 'error',
        code: 'CONFIRMATION_REQUIRED',
        message: `Explicit confirmation ("${CLEAR_HISTORY_CONFIRMATION_TOKEN}") is required to clear all test history.`,
      });
      return;
    }

    try {
      const outcome = await withOperationTimeout(
        model.deleteMany({}),
        operationTimeoutMs,
        'clearAllResults'
      );
      if (!canRespond(res)) return;

      res.status(200).json({
        status: 'ok',
        persistent: true,
        deletedCount: outcome?.deletedCount ?? 0,
      });
    } catch (error) {
      handleDatabaseError(error, res, next);
    }
  }

  return {
    createResult,
    listResults,
    getResultById,
    deleteResultById,
    clearAllResults,
  };
}
