/**
 * Creates Express handlers for Meta OAuth flows and Mock Mode account connections.
 */
export function createOAuthController({ config, oauthService }) {
  function startMetaOAuth(req, res, next) {
    try {
      const redirectAfter = req.query?.redirectAfter || '/accounts';
      const rerequest =
        req.query?.rerequest === '1' ||
        String(req.query?.rerequest || '').toLowerCase() === 'true';
      const authorizeUrl = oauthService.startMetaOAuth({
        adminSessionId: req.adminSession.id,
        redirectAfter,
        rerequest,
      });
      res.redirect(302, authorizeUrl);
    } catch (err) {
      next(err);
    }
  }

  async function handleMetaCallback(req, res) {
    const baseFrontend = config.frontendOrigin.replace(/\/+$/, '');
    try {
      const { connectedAccounts, skippedPersonalCount, missingRequiredScopes, redirectAfter } =
        await oauthService.handleMetaCallback({
          code: req.query?.code,
          state: req.query?.state,
          error: req.query?.error,
          errorDescription: req.query?.error_description,
          adminSessionId: req.adminSession.id,
          workspaceId: req.adminSession.workspaceId,
        });

      const params = new URLSearchParams({
        oauth: 'connected',
        count: String(connectedAccounts.length),
      });
      if (skippedPersonalCount > 0) {
        params.set('skippedPersonal', String(skippedPersonalCount));
      }
      if (Array.isArray(missingRequiredScopes) && missingRequiredScopes.length > 0) {
        params.set('missingScopes', missingRequiredScopes.join(','));
      }
      res.redirect(302, `${baseFrontend}${redirectAfter}?${params.toString()}`);
    } catch (err) {
      const params = new URLSearchParams({
        oauth: 'error',
        code: err.code || 'OAUTH_FAILED',
        message: err.message || 'Meta OAuth connection failed.',
      });
      res.redirect(302, `${baseFrontend}/accounts?${params.toString()}`);
    }
  }

  function mockConnect(req, res, next) {
    try {
      const account = oauthService.connectMockAccount({
        workspaceId: req.adminSession.workspaceId,
        platform: req.body?.platform,
        displayName: req.body?.displayName,
        username: req.body?.username,
      });
      res.status(201).json({
        success: true,
        data: { account },
      });
    } catch (err) {
      next(err);
    }
  }

  return { startMetaOAuth, handleMetaCallback, mockConnect };
}
