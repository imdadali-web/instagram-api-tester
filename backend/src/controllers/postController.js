/**
 * Creates controller handlers for multi-platform post publishing.
 */
export function createPostController({ publishService }) {
  async function publishPost(req, res, next) {
    try {
      const { accountId, rawPayload } = req.publishInput;
      const { historyRecord, result, logs } = await publishService.publishToAccount({
        workspaceId: req.adminSession.workspaceId,
        accountId,
        rawPayload,
      });

      res.status(200).json({
        success: true,
        data: {
          historyRecord,
          result,
        },
        logs,
      });
    } catch (err) {
      next(err);
    }
  }

  return { publishPost };
}
