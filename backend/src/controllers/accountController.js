/**
 * Creates controller handlers for connected accounts and supported platform providers.
 */
export function createAccountController({ accountService, providerRegistry }) {
  function listProviders(_req, res) {
    res.status(200).json({
      success: true,
      data: {
        providers: providerRegistry.listMetadata(),
      },
    });
  }

  function listAccounts(req, res) {
    const accounts = accountService.listAccounts({
      workspaceId: req.adminSession.workspaceId,
      platform: req.query?.platform,
      status: req.query?.status,
    });
    res.status(200).json({
      success: true,
      data: { accounts },
    });
  }

  async function verifyAccount(req, res, next) {
    try {
      const account = await accountService.verifyAccount(
        req.params.id,
        req.adminSession.workspaceId
      );
      res.status(200).json({
        success: true,
        data: { account },
      });
    } catch (err) {
      next(err);
    }
  }

  async function disconnectAccount(req, res, next) {
    try {
      const account = await accountService.disconnectAccount(
        req.params.id,
        req.adminSession.workspaceId
      );
      res.status(200).json({
        success: true,
        data: { account },
      });
    } catch (err) {
      next(err);
    }
  }

  return { listProviders, listAccounts, verifyAccount, disconnectAccount };
}
