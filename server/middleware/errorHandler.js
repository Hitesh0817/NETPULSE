import { env, redactSensitiveText } from '../config/env.js';

export function apiNotFoundHandler(req, res) {
  res.status(404).json({
    status: 'error',
    message: `API endpoint not found: ${req.method} ${req.originalUrl}`,
  });
}

export function errorHandler(err, _req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const statusCode = Number.isInteger(err?.statusCode)
    ? err.statusCode
    : err?.message === 'Origin not allowed by CORS policy'
      ? 403
      : 500;

  const payload = {
    status: 'error',
    message:
      statusCode >= 500 && env.isProduction
        ? 'An internal server error occurred.'
        : redactSensitiveText(err?.message || 'An unexpected error occurred.'),
  };

  return res.status(statusCode).json(payload);
}
