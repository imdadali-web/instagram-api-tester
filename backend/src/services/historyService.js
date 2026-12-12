import { AppError } from '../middleware/errorMiddleware.js';

/**
 * Read-only service for Publishing History listings and Post Detail inspection.
 */
export function createHistoryService({ historyRepo }) {
  function listHistory({ workspaceId = 'default', platform, accountId, status, limit = 50, offset = 0 } = {}) {
    return historyRepo.listHistory({ workspaceId, platform, accountId, status, limit, offset });
  }

  function getHistoryDetail(id, workspaceId = 'default') {
    const detail = historyRepo.getHistoryById(id, workspaceId);
    if (!detail) {
      throw new AppError({
        statusCode: 404,
        code: 'HISTORY_NOT_FOUND',
        message: 'Publishing history record was not found.',
      });
    }
    return detail;
  }

  return { listHistory, getHistoryDetail };
}
