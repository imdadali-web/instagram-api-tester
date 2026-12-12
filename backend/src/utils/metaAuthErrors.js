const TOKEN_AUTH_SUBCODES = new Set([458, 459, 460, 463, 464, 467, 490]);

/**
 * Detects expired, revoked, checkpointed, or otherwise invalidated Meta access tokens,
 * including HTTP 400 OAuthException responses where stored tokenExpiresAt has not yet passed.
 */
export function isMetaTokenAuthError(res) {
  if (!res) {
    return false;
  }
  const code = Number(res.errorCode);
  const subcode = Number(res.errorSubcode);
  return (
    res.status === 401 ||
    code === 190 ||
    code === 102 ||
    TOKEN_AUTH_SUBCODES.has(subcode)
  );
}

/**
 * Formats an actionable reconnection message when a Meta token was invalidated upstream.
 */
export function formatReconnectMessage(rawMessage, fallbackDetail = 'Access token is invalid or revoked.') {
  const detail = rawMessage || fallbackDetail;
  if (/reconnect/i.test(detail)) {
    return detail;
  }
  return `${detail} Reconnect the account via Meta OAuth.`;
}
