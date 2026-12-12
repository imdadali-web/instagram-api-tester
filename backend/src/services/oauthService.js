import { hasMetaOAuthConfig, validateRequiredMetaScopes } from '../config/env.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { requestJson } from '../utils/httpClient.js';
import { isMetaTokenAuthError } from '../utils/metaAuthErrors.js';

const SUPPORTED_IG_TYPES = new Set(['BUSINESS', 'MEDIA_CREATOR', 'CREATOR']);
const MAX_ACCOUNT_DISCOVERY_PAGES = 10;

function computeExpiresAtIso(expiresInRaw) {
  const seconds = Number(expiresInRaw);
  return Number.isFinite(seconds) && seconds > 0
    ? new Date(Date.now() + seconds * 1000).toISOString()
    : null;
}

function appendQueryParams(baseUrl, searchParams) {
  const separator = baseUrl.includes('?') ? '&' : '?';
  return `${baseUrl}${separator}${searchParams.toString()}`;
}

function normalizeIgAccountType(rawType) {
  if (!rawType || typeof rawType !== 'string') {
    return 'business';
  }
  const upper = rawType.toUpperCase();
  if (upper.includes('CREATOR')) {
    return 'creator';
  }
  if (upper === 'BUSINESS') {
    return 'business';
  }
  if (upper === 'PERSONAL') {
    return 'personal';
  }
  return 'business';
}

/**
 * Orchestrates Meta OAuth flows, anti-CSRF state validation, account discovery,
 * AES-256-GCM credential encryption, and Mock Mode simulated account connections.
 */
export function createOAuthService({
  config,
  sessionRepo,
  accountRepo,
  cryptoService,
  providerRegistry,
  logService,
  fetchImpl = fetch,
  secretRegistry,
}) {
  function startMetaOAuth({ adminSessionId, redirectAfter = '/accounts', rerequest = false }) {
    if (!config.metaOauthEnabled) {
      throw new AppError({
        statusCode: 400,
        code: 'META_OAUTH_DISABLED',
        message: 'Meta OAuth account connection is disabled. Set META_OAUTH_ENABLED=true in backend/.env to connect real Meta accounts.',
      });
    }

    if (!hasMetaOAuthConfig(config)) {
      throw new AppError({
        statusCode: 500,
        code: 'META_OAUTH_NOT_CONFIGURED',
        message:
          'Meta OAuth settings (META_APP_ID, META_APP_SECRET, META_REDIRECT_URI, META_OAUTH_AUTHORIZE_URL, META_TOKEN_EXCHANGE_URL) are not configured on the server.',
      });
    }

    const stateRecord = sessionRepo.createOAuthState({
      adminSessionId,
      providerScope: 'meta',
      redirectAfter,
    });

    const params = new URLSearchParams({
      client_id: config.metaAppId,
      redirect_uri: config.metaRedirectUri,
      state: stateRecord.stateToken,
      response_type: 'code',
    });
    if (config.metaOauthScopes) {
      params.set('scope', config.metaOauthScopes);
    }
    if (rerequest) {
      params.set('auth_type', 'rerequest');
    }

    const separator = config.metaOauthAuthorizeUrl.includes('?') ? '&' : '?';
    return `${config.metaOauthAuthorizeUrl}${separator}${params.toString()}`;
  }

  async function handleMetaCallback({ code, state, error, errorDescription, adminSessionId, workspaceId = 'default' }) {
    if (!config.metaOauthEnabled) {
      throw new AppError({
        statusCode: 400,
        code: 'META_OAUTH_DISABLED',
        message: 'Meta OAuth account connection is disabled.',
      });
    }

    if (error) {
      logService.addLog({
        platform: 'oauth',
        mode: 'live',
        operation: 'Meta OAuth Callback',
        method: 'GET',
        endpoint: '/api/oauth/meta/callback',
        httpStatus: 400,
        outcome: 'error',
        message: errorDescription || `Meta authorization cancelled or failed (${error}).`,
      });
      throw new AppError({
        statusCode: 400,
        code: 'OAUTH_DENIED',
        message: errorDescription || `Meta authorization failed: ${error}`,
      });
    }

    const consumed = sessionRepo.consumeOAuthState({ stateToken: state, adminSessionId });
    if (!consumed) {
      logService.addLog({
        platform: 'oauth',
        mode: 'live',
        operation: 'Meta OAuth State Validation',
        method: 'GET',
        endpoint: '/api/oauth/meta/callback',
        httpStatus: 403,
        outcome: 'error',
        message: 'Rejected OAuth callback with missing, expired, or replayed state parameter.',
      });
      throw new AppError({
        statusCode: 403,
        code: 'OAUTH_STATE_INVALID',
        message: 'Invalid or expired OAuth state parameter.',
      });
    }

    if (!code) {
      throw new AppError({
        statusCode: 400,
        code: 'OAUTH_CODE_MISSING',
        message: 'Missing authorization code from Meta callback.',
      });
    }

    if (!hasMetaOAuthConfig(config)) {
      throw new AppError({
        statusCode: 500,
        code: 'META_OAUTH_NOT_CONFIGURED',
        message: 'Meta OAuth server settings are incomplete.',
      });
    }

    secretRegistry?.register(config.metaAppSecret);
    secretRegistry?.register(code);

    // Step 1: Exchange authorization code for initial user access token via official Meta GET endpoint
    const exchangeParams = new URLSearchParams({
      client_id: config.metaAppId,
      redirect_uri: config.metaRedirectUri,
      client_secret: config.metaAppSecret,
      code,
    });
    const codeExchangeUrl = appendQueryParams(config.metaTokenExchangeUrl, exchangeParams);

    const tokenRes = await requestJson(codeExchangeUrl, {
      method: 'GET',
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets: secretRegistry?.getSecrets() || [config.metaAppSecret, code],
    });

    const initialUserToken = tokenRes.data?.access_token;
    if (!tokenRes.ok || !initialUserToken) {
      logService.addLog({
        platform: 'oauth',
        mode: 'live',
        operation: 'Meta OAuth Token Exchange',
        method: 'GET',
        endpoint: '/oauth/access_token',
        httpStatus: tokenRes.status,
        outcome: 'error',
        message: tokenRes.errorMessage || 'Failed to exchange authorization code for user access token.',
      });
      throw new AppError({
        statusCode: 502,
        code: 'OAUTH_TOKEN_EXCHANGE_FAILED',
        message: tokenRes.errorMessage || 'Failed to exchange OAuth code for access token.',
      });
    }

    secretRegistry?.register(initialUserToken);
    const initialTokenExpiresAt = computeExpiresAtIso(tokenRes.data?.expires_in);

    // Step 2: Upgrade short-lived user access token to a 60-day long-lived user access token when supported
    let userAccessToken = initialUserToken;
    let userTokenExpiresAt = initialTokenExpiresAt;
    let usedLongLivedUserToken = false;

    const longLivedParams = new URLSearchParams({
      grant_type: 'fb_exchange_token',
      client_id: config.metaAppId,
      client_secret: config.metaAppSecret,
      fb_exchange_token: initialUserToken,
    });
    const longLivedUrl = appendQueryParams(config.metaTokenExchangeUrl, longLivedParams);

    const longRes = await requestJson(longLivedUrl, {
      method: 'GET',
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets: secretRegistry?.getSecrets() || [config.metaAppSecret, initialUserToken],
    });

    if (longRes.ok && longRes.data?.access_token) {
      userAccessToken = longRes.data.access_token;
      secretRegistry?.register(userAccessToken);
      usedLongLivedUserToken = true;
      userTokenExpiresAt = computeExpiresAtIso(longRes.data?.expires_in) || initialTokenExpiresAt;

      logService.addLog({
        platform: 'oauth',
        mode: 'live',
        operation: 'Meta Long-Lived Token Exchange',
        method: 'GET',
        endpoint: '/oauth/access_token?grant_type=fb_exchange_token',
        httpStatus: longRes.status,
        outcome: 'success',
        message: 'Exchanged user access token for long-lived Meta user token.',
      });
    } else if (isMetaTokenAuthError(longRes)) {
      logService.addLog({
        platform: 'oauth',
        mode: 'live',
        operation: 'Meta Long-Lived Token Exchange',
        method: 'GET',
        endpoint: '/oauth/access_token?grant_type=fb_exchange_token',
        httpStatus: longRes.status,
        outcome: 'error',
        message: longRes.errorMessage || 'Rejected user access token during long-lived token exchange.',
      });
      throw new AppError({
        statusCode: 502,
        code: 'OAUTH_TOKEN_EXCHANGE_FAILED',
        message: longRes.errorMessage || 'Long-lived Meta token exchange failed.',
      });
    } else {
      logService.addLog({
        platform: 'oauth',
        mode: 'live',
        operation: 'Meta Long-Lived Token Exchange',
        method: 'GET',
        endpoint: '/oauth/access_token?grant_type=fb_exchange_token',
        httpStatus: longRes.status || 0,
        outcome: 'error',
        message:
          longRes.errorMessage ||
          'Long-lived token exchange unsupported; retaining initial user token expiration metadata.',
      });
    }

    const requestedScopes = config.metaOauthScopes
      ? config.metaOauthScopes.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

    // Step 3: Check actually granted permissions when Meta /me/permissions is available
    let effectiveScopes = requestedScopes;
    const permRes = await requestJson(`${config.metaApiBaseUrl}/me/permissions`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${userAccessToken}` },
      timeoutMs: config.requestTimeoutMs,
      fetchImpl,
      secrets: secretRegistry?.getSecrets() || [userAccessToken],
    });

    if (permRes.ok && Array.isArray(permRes.data?.data)) {
      const granted = [];
      const declined = [];
      for (const entry of permRes.data.data) {
        if (!entry?.permission) continue;
        const permName = String(entry.permission).trim();
        if (entry.status === 'granted') {
          granted.push(permName);
        } else {
          declined.push(`${permName}:${entry.status || 'unknown'}`);
        }
      }

      effectiveScopes = granted;
      const scopeAudit = validateRequiredMetaScopes(granted);

      logService.addLog({
        platform: 'oauth',
        mode: 'live',
        operation: 'Verify Granted Permissions',
        method: 'GET',
        endpoint: '/me/permissions',
        httpStatus: permRes.status,
        outcome: scopeAudit.valid ? 'success' : 'error',
        message: `GET /me/permissions HTTP ${permRes.status}: granted=[${granted.join(', ')}]${
          declined.length ? `, nonGranted=[${declined.join(', ')}]` : ''
        }`,
      });

      // Missing optional permissions (anything outside REQUIRED_META_OAUTH_SCOPES) do not block OAuth.
      // Missing genuinely required permissions fail fast with an actionable error.
      if (!scopeAudit.valid) {
        const missingMsg = `Missing required Meta permission(s): ${scopeAudit.missing.join(
          ', '
        )}. Reconnect via Meta OAuth and approve all required Facebook Page and Instagram publishing permissions.`;
        throw new AppError({
          statusCode: 403,
          code: 'OAUTH_MISSING_PERMISSIONS',
          message: missingMsg,
        });
      }
    } else if (!permRes.ok) {
      logService.addLog({
        platform: 'oauth',
        mode: 'live',
        operation: 'Verify Granted Permissions',
        method: 'GET',
        endpoint: '/me/permissions',
        httpStatus: permRes.status || 0,
        outcome: 'error',
        message: `GET /me/permissions returned HTTP ${permRes.status || 0}${
          permRes.errorCode ? ` (Meta code ${permRes.errorCode})` : ''
        }: ${permRes.errorMessage || 'Permissions endpoint unavailable.'}`,
      });
    }

    // Step 4: Discover authorized Facebook Pages & linked Instagram Professional accounts (excluding non-existent IGUser account_type)
    const pages = [];
    const seenPageIds = new Set();
    const pageFields =
      'id,name,access_token,instagram_business_account{id,username,name},connected_instagram_account{id,username,name}';
    let nextAccountsUrl = `${config.metaApiBaseUrl}/me/accounts?fields=${pageFields}&limit=100`;
    let pageBatchCount = 0;
    let lastAccountsStatus = 200;

    while (nextAccountsUrl && pageBatchCount < MAX_ACCOUNT_DISCOVERY_PAGES) {
      pageBatchCount += 1;
      const pagesRes = await requestJson(nextAccountsUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${userAccessToken}` },
        timeoutMs: config.requestTimeoutMs,
        fetchImpl,
        secrets: secretRegistry?.getSecrets() || [userAccessToken],
      });
      lastAccountsStatus = pagesRes.status || 0;

      if (!pagesRes.ok) {
        logService.addLog({
          platform: 'oauth',
          mode: 'live',
          operation: 'Discover Authorized Accounts',
          method: 'GET',
          endpoint: '/me/accounts',
          httpStatus: pagesRes.status,
          outcome: 'error',
          message: `GET /me/accounts failed (HTTP ${pagesRes.status}${
            pagesRes.errorCode ? `, Meta code ${pagesRes.errorCode}` : ''
          }): ${pagesRes.errorMessage || 'Failed to retrieve authorized Facebook Pages.'}`,
        });
        throw new AppError({
          statusCode: 502,
          code: 'ACCOUNT_DISCOVERY_FAILED',
          message: pagesRes.errorMessage || 'Failed to discover authorized Facebook Pages or Instagram accounts.',
        });
      }

      const batch = Array.isArray(pagesRes.data?.data) ? pagesRes.data.data : [];
      for (const page of batch) {
        const pid = page?.id ? String(page.id) : null;
        if (pid && !seenPageIds.has(pid)) {
          seenPageIds.add(pid);
          pages.push(page);
        }
      }
      nextAccountsUrl = typeof pagesRes.data?.paging?.next === 'string' ? pagesRes.data.paging.next : null;
    }

    const meAccountsIgCount = pages.filter(
      (p) => p?.instagram_business_account?.id || p?.connected_instagram_account?.id
    ).length;

    logService.addLog({
      platform: 'oauth',
      mode: 'live',
      operation: 'Discover Authorized Accounts',
      method: 'GET',
      endpoint: '/me/accounts',
      httpStatus: lastAccountsStatus,
      outcome: 'success',
      message: `GET /me/accounts HTTP ${lastAccountsStatus}: returned ${pages.length} Page(s) and ${meAccountsIgCount} linked Instagram account(s).`,
    });

    // Fallback for Meta Business Portfolio-managed Pages when /me/accounts returns 0 Pages
    if (pages.length === 0) {
      const bizRes = await requestJson(`${config.metaApiBaseUrl}/me/businesses?fields=id,name&limit=100`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${userAccessToken}` },
        timeoutMs: config.requestTimeoutMs,
        fetchImpl,
        secrets: secretRegistry?.getSecrets() || [userAccessToken],
      });

      if (bizRes.ok && Array.isArray(bizRes.data?.data)) {
        const businesses = bizRes.data.data;
        let bizPagesFound = 0;
        let bizIgFound = 0;

        for (const biz of businesses) {
          if (!biz?.id) continue;
          for (const edge of ['owned_pages', 'client_pages']) {
            const edgeUrl = `${config.metaApiBaseUrl}/${encodeURIComponent(
              String(biz.id)
            )}/${edge}?fields=${pageFields}&limit=100`;
            const edgeRes = await requestJson(edgeUrl, {
              method: 'GET',
              headers: { Authorization: `Bearer ${userAccessToken}` },
              timeoutMs: config.requestTimeoutMs,
              fetchImpl,
              secrets: secretRegistry?.getSecrets() || [userAccessToken],
            });
            if (edgeRes.ok && Array.isArray(edgeRes.data?.data)) {
              for (const page of edgeRes.data.data) {
                const pid = page?.id ? String(page.id) : null;
                if (pid && !seenPageIds.has(pid)) {
                  seenPageIds.add(pid);
                  pages.push(page);
                  bizPagesFound += 1;
                  if (page?.instagram_business_account?.id || page?.connected_instagram_account?.id) {
                    bizIgFound += 1;
                  }
                }
              }
            }
          }
        }

        logService.addLog({
          platform: 'oauth',
          mode: 'live',
          operation: 'Discover Business Portfolios',
          method: 'GET',
          endpoint: '/me/businesses',
          httpStatus: bizRes.status,
          outcome: 'success',
          message: `GET /me/businesses HTTP ${bizRes.status}: found ${businesses.length} Business Portfolio(s), ${bizPagesFound} Page(s), and ${bizIgFound} linked Instagram account(s).`,
        });
      } else {
        logService.addLog({
          platform: 'oauth',
          mode: 'live',
          operation: 'Discover Business Portfolios',
          method: 'GET',
          endpoint: '/me/businesses',
          httpStatus: bizRes.status || 0,
          outcome: 'error',
          message: `GET /me/businesses returned HTTP ${bizRes.status || 0}${
            bizRes.errorCode ? ` (Meta code ${bizRes.errorCode})` : ''
          }: ${bizRes.errorMessage || 'Business portfolio lookup skipped or unavailable.'}`,
        });
      }
    }

    const connectedAccounts = [];
    let skippedPersonalCount = 0;
    let discoveredPageCount = 0;
    let discoveredIgCount = 0;

    for (const page of pages) {
      const pageToken = page.access_token || userAccessToken;
      secretRegistry?.register(pageToken);

      // Per Meta Graph API docs, Page tokens issued from a long-lived User token are non-expiring;
      // otherwise retain the User token expiration timestamp.
      const pageTokenExpiresAt =
        page.access_token && usedLongLivedUserToken ? null : userTokenExpiresAt;

      const encryptedPageCred = cryptoService.encryptToken(pageToken);
      const savedPage = accountRepo.upsertAccountWithCredential({
        workspaceId,
        platform: 'facebook_page',
        externalAccountId: String(page.id),
        accountType: 'page',
        displayName: page.name || `Facebook Page ${page.id}`,
        username: null,
        status: 'active',
        isMock: false,
        grantedScopes: effectiveScopes,
        credential: {
          ...encryptedPageCred,
          tokenKind: 'facebook_page_token',
          tokenExpiresAt: pageTokenExpiresAt,
        },
      });
      connectedAccounts.push(savedPage);
      discoveredPageCount += 1;

      const ig = page.instagram_business_account || page.connected_instagram_account;
      if (ig?.id) {
        const rawIgType = ig.account_type ? String(ig.account_type).toUpperCase() : 'BUSINESS';
        if (rawIgType === 'PERSONAL' || (ig.account_type && !SUPPORTED_IG_TYPES.has(rawIgType))) {
          skippedPersonalCount += 1;
          continue;
        }

        const igCred = cryptoService.encryptToken(pageToken);
        const savedIg = accountRepo.upsertAccountWithCredential({
          workspaceId,
          platform: 'instagram',
          externalAccountId: String(ig.id),
          accountType: normalizeIgAccountType(ig.account_type),
          displayName: ig.name || ig.username || `Instagram ${ig.id}`,
          username: ig.username || null,
          status: 'active',
          isMock: false,
          grantedScopes: effectiveScopes,
          credential: {
            ...igCred,
            tokenKind: 'instagram_token',
            tokenExpiresAt: pageTokenExpiresAt,
          },
        });
        connectedAccounts.push(savedIg);
        discoveredIgCount += 1;
      }
    }

    logService.addLog({
      platform: 'oauth',
      mode: 'live',
      operation: 'Meta OAuth Connect Completed',
      method: 'GET',
      endpoint: '/api/oauth/meta/callback',
      httpStatus: 200,
      outcome: 'success',
      message: `Connected ${connectedAccounts.length} authorized account(s) (${discoveredPageCount} Facebook Page(s), ${discoveredIgCount} Instagram account(s))${
        skippedPersonalCount ? ` (skipped ${skippedPersonalCount} unsupported personal IG account)` : ''
      }.`,
    });

    return {
      connectedAccounts,
      skippedPersonalCount,
      missingRequiredScopes: [],
      redirectAfter: consumed.redirectAfter,
    };
  }

  function connectMockAccount({ workspaceId = 'default', platform, displayName, username }) {
    if (config.publishMode !== 'mock') {
      throw new AppError({
        statusCode: 403,
        code: 'MOCK_DISABLED_IN_LIVE',
        message: 'Mock account connection is disabled while PUBLISH_MODE=live.',
      });
    }

    const provider = providerRegistry.get(platform);
    const suffix = String(Date.now()).slice(-6);
    const externalAccountId =
      platform === 'instagram' ? `mock_ig_${suffix}` : `mock_fb_page_${suffix}`;

    const resolvedName =
      (typeof displayName === 'string' && displayName.trim()) ||
      (platform === 'instagram' ? `Demo IG Creator ${suffix}` : `Demo Agency Page ${suffix}`);
    const resolvedUsername =
      platform === 'instagram'
        ? (typeof username === 'string' && username.trim()) || `demo_ig_${suffix}`
        : (typeof username === 'string' && username.trim()) || `demo.page.${suffix}`;

    const encrypted = cryptoService.encryptToken(`mock_token_${externalAccountId}`);
    const account = accountRepo.upsertAccountWithCredential({
      workspaceId,
      platform: provider.metadata.id,
      externalAccountId,
      accountType: 'mock',
      displayName: resolvedName,
      username: resolvedUsername,
      status: 'active',
      isMock: true,
      grantedScopes: ['mock_publish', 'mock_read'],
      credential: {
        ...encrypted,
        tokenKind: 'mock_token',
        tokenExpiresAt: null,
      },
    });

    logService.addLog({
      platform,
      mode: 'mock',
      operation: 'Mock Account Connected',
      method: 'POST',
      endpoint: '/api/oauth/mock/connect',
      httpStatus: 200,
      outcome: 'success',
      message: `Connected mock ${provider.metadata.displayName} account "${resolvedName}".`,
    });

    return account;
  }

  return { startMetaOAuth, handleMetaCallback, connectMockAccount };
}
