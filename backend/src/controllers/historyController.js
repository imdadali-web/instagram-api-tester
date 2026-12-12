/**
 * Creates read-only controller handlers for persistent Publishing History.
 */
export function createHistoryController({ historyService }) {
  function listHistory(req, res) {
    const records = historyService.listHistory({
      workspaceId: req.adminSession.workspaceId,
      platform: req.query?.platform,
      accountId: req.query?.accountId,
      status: req.query?.status,
      limit: req.query?.limit,
      offset: req.query?.offset,
    });

    res.status(200).json({
      success: true,
      data: { records },
    });
  }

  function getHistoryDetail(req, res, next) {
    try {
      const detail = historyService.getHistoryDetail(req.params.id, req.adminSession.workspaceId);
      res.status(200).json({
        success: true,
        data: detail,
      });
    } catch (err) {
      next(err);
    }
  }

  return { listHistory, getHistoryDetail };
}
