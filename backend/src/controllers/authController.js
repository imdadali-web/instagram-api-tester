export const SESSION_COOKIE_NAME = 'sm_admin_session';

/**
 * Creates Express handlers for single-admin workspace login, logout, and session checks.
 */
export function createAuthController({ config, adminAuthService }) {
  const cookieOptions = {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production',
    signed: true,
    path: '/',
    maxAge: 8 * 60 * 60 * 1000,
  };

  function login(req, res, next) {
    try {
      const session = adminAuthService.login({
        username: req.body?.username,
        password: req.body?.password,
      });

      res.cookie(SESSION_COOKIE_NAME, session.id, cookieOptions);
      res.status(200).json({
        success: true,
        data: {
          authenticated: true,
          username: session.username,
          workspaceId: session.workspaceId,
          mode: config.publishMode,
          metaOauthEnabled: Boolean(config.metaOauthEnabled),
        },
      });
    } catch (err) {
      next(err);
    }
  }

  function logout(req, res) {
    const sessionId = req.signedCookies?.[SESSION_COOKIE_NAME];
    adminAuthService.logout(sessionId);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.status(200).json({
      success: true,
      data: {
        authenticated: false,
      },
    });
  }

  function getSession(req, res) {
    const sessionId = req.signedCookies?.[SESSION_COOKIE_NAME];
    const session = adminAuthService.validateSession(sessionId);
    res.status(200).json({
      success: true,
      data: {
        authenticated: Boolean(session),
        username: session ? session.username : null,
        workspaceId: session ? session.workspaceId : null,
        mode: config.publishMode,
        metaOauthEnabled: Boolean(config.metaOauthEnabled),
      },
    });
  }

  return { login, logout, getSession };
}
