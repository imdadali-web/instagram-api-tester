/**
 * HTTP controller for scheduled post creation, calendar queries, updates, cancellation, and retries.
 */
export function createScheduledPostController({ scheduledPostService }) {
  async function create(req, res, next) {
    try {
      const scheduledPost = await scheduledPostService.schedulePost({
        workspaceId: req.adminSession.workspaceId,
        accountId: req.body?.accountId,
        caption: req.body?.caption,
        mediaId: req.body?.mediaId,
        imageUrl: req.body?.imageUrl,
        scheduledAt: req.body?.scheduledAt,
      });

      res.status(201).json({
        success: true,
        data: { scheduledPost },
      });
    } catch (err) {
      next(err);
    }
  }

  function list(req, res, next) {
    try {
      const scheduledPosts = scheduledPostService.listScheduledPosts({
        workspaceId: req.adminSession.workspaceId,
        start: req.query?.start,
        end: req.query?.end,
        accountId: req.query?.accountId,
        platform: req.query?.platform,
        status: req.query?.status,
        limit: req.query?.limit,
        offset: req.query?.offset,
      });

      res.status(200).json({
        success: true,
        data: { scheduledPosts },
      });
    } catch (err) {
      next(err);
    }
  }

  function detail(req, res, next) {
    try {
      const data = scheduledPostService.getScheduledPostDetail(
        req.params.id,
        req.adminSession.workspaceId
      );
      res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      next(err);
    }
  }

  async function update(req, res, next) {
    try {
      const scheduledPost = await scheduledPostService.updateScheduledPost(
        req.params.id,
        req.adminSession.workspaceId,
        req.body || {}
      );
      res.status(200).json({
        success: true,
        data: { scheduledPost },
      });
    } catch (err) {
      next(err);
    }
  }

  function cancel(req, res, next) {
    try {
      const scheduledPost = scheduledPostService.cancelScheduledPost(
        req.params.id,
        req.adminSession.workspaceId
      );
      res.status(200).json({
        success: true,
        data: { scheduledPost },
      });
    } catch (err) {
      next(err);
    }
  }

  async function retry(req, res, next) {
    try {
      const scheduledPost = await scheduledPostService.retryScheduledPost(
        req.params.id,
        req.adminSession.workspaceId,
        { scheduledAt: req.body?.scheduledAt || null }
      );
      res.status(200).json({
        success: true,
        data: { scheduledPost },
      });
    } catch (err) {
      next(err);
    }
  }

  return {
    create,
    list,
    detail,
    update,
    cancel,
    retry,
  };
}
