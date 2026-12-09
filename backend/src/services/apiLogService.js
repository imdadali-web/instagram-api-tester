import { randomUUID } from 'node:crypto';
import { redactText } from '../utils/redactor.js';

const MAX_LOG_ENTRIES = 100;

function sanitizeEndpoint(endpoint) {
  if (typeof endpoint !== 'string') {
    return '/';
  }
  const [pathOnly] = endpoint.split('?');
  return pathOnly || '/';
}

/**
 * Creates a transient, bounded in-memory operation log store per backend process.
 */
export function createApiLogService({ getSecrets = () => [] } = {}) {
  const entries = [];

  function addLog({ mode, operation, method, endpoint, httpStatus, outcome, message }) {
    const secrets = getSecrets();
    const record = {
      id: randomUUID(),
      timestamp: new Date().toISOString(),
      mode: mode === 'live' ? 'live' : 'mock',
      operation: String(operation || 'Unknown Operation'),
      method: method === 'GET' ? 'GET' : 'POST',
      endpoint: sanitizeEndpoint(endpoint),
      httpStatus: Number.isFinite(httpStatus) ? httpStatus : 0,
      outcome: outcome === 'success' ? 'success' : 'error',
      message: redactText(String(message || ''), secrets),
    };

    entries.push(record);
    if (entries.length > MAX_LOG_ENTRIES) {
      entries.splice(0, entries.length - MAX_LOG_ENTRIES);
    }
    return record;
  }

  function getLogs() {
    return [...entries];
  }

  function clearLogs() {
    entries.length = 0;
  }

  return { addLog, getLogs, clearLogs };
}
