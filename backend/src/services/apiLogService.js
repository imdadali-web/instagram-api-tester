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
 * Creates a redacting operation log service backed by SQLite historyRepo when provided,
 * or bounded in-memory storage when run standalone.
 */
export function createApiLogService({ getSecrets = () => [], historyRepo = null } = {}) {
  const memoryEntries = [];

  function addLog({
    historyId = null,
    platform = 'system',
    mode,
    operation,
    method,
    endpoint,
    httpStatus,
    outcome,
    message,
  }) {
    const secrets = getSecrets();
    const sanitized = {
      id: randomUUID(),
      historyId,
      platform: String(platform || 'system'),
      mode: mode === 'live' ? 'live' : 'mock',
      operation: String(operation || 'Unknown Operation'),
      method: method === 'GET' || method === 'DELETE' ? method : 'POST',
      endpoint: sanitizeEndpoint(endpoint),
      httpStatus: Number.isFinite(httpStatus) ? httpStatus : 0,
      outcome: outcome === 'success' ? 'success' : 'error',
      message: redactText(String(message || ''), secrets),
    };

    if (historyRepo) {
      const saved = historyRepo.addLogEntry(sanitized);
      return { ...saved, timestamp: saved.createdAt };
    }

    const record = { ...sanitized, timestamp: new Date().toISOString(), createdAt: new Date().toISOString() };
    memoryEntries.push(record);
    if (memoryEntries.length > MAX_LOG_ENTRIES) {
      memoryEntries.splice(0, memoryEntries.length - MAX_LOG_ENTRIES);
    }
    return record;
  }

  function getLogs() {
    if (historyRepo) {
      return historyRepo.listRecentLogs(MAX_LOG_ENTRIES).map((entry) => ({
        ...entry,
        timestamp: entry.createdAt,
      }));
    }
    return [...memoryEntries];
  }

  function clearLogs() {
    if (historyRepo) {
      historyRepo.clearAllLogs();
    } else {
      memoryEntries.length = 0;
    }
  }

  return { addLog, getLogs, clearLogs };
}
