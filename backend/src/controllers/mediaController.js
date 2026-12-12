/**
 * HTTP controller for media upload configuration, upload creation, authorized preview streaming, and cleanup.
 */
export function createMediaController({ mediaService }) {
  function getConfig(_req, res) {
    const data = mediaService.getClientConfig();
    res.status(200).json({
      success: true,
      data,
    });
  }

  async function uploadMedia(req, res, next) {
    try {
      const media = await mediaService.uploadImage({
        file: req.file,
        workspaceId: req.adminSession.workspaceId,
      });

      res.status(201).json({
        success: true,
        data: { media },
      });
    } catch (err) {
      next(err);
    }
  }

  async function getMediaContent(req, res, next) {
    try {
      const { buffer, mimeType, originalFilename } = await mediaService.getMediaContent({
        mediaId: req.params.id,
        workspaceId: req.adminSession.workspaceId,
      });

      res.setHeader('Content-Type', mimeType);
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `inline; filename="${originalFilename}"`);
      res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  }

  async function deleteMedia(req, res, next) {
    try {
      const result = await mediaService.deleteTemporaryMedia({
        mediaId: req.params.id,
        workspaceId: req.adminSession.workspaceId,
      });

      res.status(200).json({
        success: true,
        data: result,
      });
    } catch (err) {
      next(err);
    }
  }

  return {
    getConfig,
    uploadMedia,
    getMediaContent,
    deleteMedia,
  };
}
