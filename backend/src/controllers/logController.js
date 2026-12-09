/**
 * Creates controller handlers for transient session operation logs.
 */
export function createLogController({ logService }) {
  function getLogs(_req, res) {
    res.status(200).json({
      success: true,
      data: {
        logs: logService.getLogs(),
      },
    });
  }

  function clearLogs(_req, res) {
    logService.clearLogs();
    res.status(200).json({
      success: true,
      data: {
        cleared: true,
      },
    });
  }

  return { getLogs, clearLogs };
}
