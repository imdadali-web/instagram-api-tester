/**
 * Creates controller handlers for target Instagram account readiness endpoints.
 */
export function createAccountController({ instagramService }) {
  async function getAccount(_req, res, next) {
    try {
      const { accountSummary, logs } = await instagramService.fetchAccountSummary();
      res.status(200).json({
        success: true,
        data: accountSummary,
        logs,
      });
    } catch (err) {
      next(err);
    }
  }

  return { getAccount };
}
