import { redactText } from '../utils/redactor.js';

/**
 * Operational application error carrying normalized HTTP status, code, and optional stage/logs.
 */
export class AppError extends Error {
  constructor({
    statusCode = 500,
    code = 'INTERNAL_ERROR',
    message,
    failedStage = null,
    logs = null,
    historyRecord = null,
  }) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.failedStage = failedStage;
    this.logs = logs;
    this.historyRecord = historyRecord;
  }
}

/**
 * Express error-handling middleware that normalizes errors and scrubs sensitive data.
 */
export function createErrorMiddleware({ getSecrets = () => [] } = {}) {
  return (err, _req, res, _next) => {
    const secrets = getSecrets();
    const statusCode = Number.isInteger(err?.statusCode) ? err.statusCode : 500;
    const code = err?.code || 'INTERNAL_ERROR';
    const rawMessage = err?.message || 'An unexpected server error occurred.';
    const message = redactText(String(rawMessage), secrets);

    const payload = {
      success: false,
      error: {
        code,
        message,
        httpStatus: statusCode,
        ...(err?.failedStage ? { failedStage: err.failedStage } : {}),
        ...(err?.historyRecord ? { historyRecord: err.historyRecord } : {}),
      },
    };

    if (Array.isArray(err?.logs)) {
      payload.logs = err.logs;
    }

    res.status(statusCode).json(payload);
  };
}
