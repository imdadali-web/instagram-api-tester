/**
 * Creates controller handlers for single-image publishing endpoints.
 */
export function createPostController({ instagramService }) {
  async function publishPost(req, res, next) {
    try {
      const { result, logs } = await instagramService.publishImagePost(req.validatedPublish);
      res.status(200).json({
        success: true,
        data: result,
        logs,
      });
    } catch (err) {
      next(err);
    }
  }

  return { publishPost };
}
