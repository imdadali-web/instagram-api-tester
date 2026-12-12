import { AppError } from '../middleware/errorMiddleware.js';

function isTokenExpiredLocally(tokenExpiresAt) {
  if (!tokenExpiresAt) {
    return false;
  }
  const parsed = Date.parse(tokenExpiresAt);
  return Number.isFinite(parsed) && parsed <= Date.now();
}

/**
 * Manages connected accounts, proactive token-expiry checks, verification, and soft disconnect.
 */
export function createAccountService({
  config,
  accountRepo,
  cryptoService,
  providerRegistry,
  logService,
  secretRegistry,
}) {
  function listAccounts({ workspaceId = 'default', platform, status } = {}) {
    const accounts = accountRepo.listAccounts({ workspaceId });
    const synced = accounts.map((account) => {
      if (account.status === 'active' && isTokenExpiredLocally(account.tokenExpiresAt)) {
        return accountRepo.updateAccountStatus(account.id, workspaceId, {
          status: 'expired',
          lastError: 'Access token has expired. Reconnect the account.',
        });
      }
      return account;
    });

    return synced.filter((acc) => {
      if (platform && acc.platform !== platform) return false;
      if (status && acc.status !== status) return false;
      return true;
    });
  }

  async function verifyAccount(id, workspaceId = 'default') {
    const record = accountRepo.getAccountWithCredential(id, workspaceId);
    if (!record) {
      throw new AppError({
        statusCode: 404,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Connected account was not found.',
      });
    }

    const { account, credential } = record;
    if (account.status === 'disconnected' || !credential) {
      throw new AppError({
        statusCode: 400,
        code: 'ACCOUNT_DISCONNECTED',
        message: 'Account is disconnected. Reconnect it via OAuth first.',
      });
    }

    if (isTokenExpiredLocally(credential.tokenExpiresAt)) {
      const updated = accountRepo.updateAccountStatus(account.id, workspaceId, {
        status: 'expired',
        lastError: 'Stored access token has expired. Reconnect the account.',
      });
      logService.addLog({
        platform: account.platform,
        mode: account.isMock ? 'mock' : config.publishMode,
        operation: 'Verify Account Connection',
        method: 'GET',
        endpoint: `/api/accounts/${account.id}/verify`,
        httpStatus: 401,
        outcome: 'error',
        message: 'Access token expired locally prior to verification.',
      });
      return updated;
    }

    const accessToken = cryptoService.decryptToken(credential);
    secretRegistry?.register(accessToken);

    const provider = providerRegistry.get(account.platform);
    const check = await provider.checkConnection({ account, accessToken });

    const updated = accountRepo.updateAccountStatus(account.id, workspaceId, {
      status: check.status,
      lastError: check.valid ? null : check.message,
    });

    logService.addLog({
      platform: account.platform,
      mode: account.isMock ? 'mock' : config.publishMode,
      operation: 'Verify Account Connection',
      method: 'GET',
      endpoint: `/api/accounts/${account.id}/verify`,
      httpStatus: check.httpStatus || (check.valid ? 200 : 502),
      outcome: check.valid ? 'success' : 'error',
      message: check.message,
    });

    return updated;
  }

  async function disconnectAccount(id, workspaceId = 'default') {
    const record = accountRepo.getAccountWithCredential(id, workspaceId);
    if (!record) {
      throw new AppError({
        statusCode: 404,
        code: 'ACCOUNT_NOT_FOUND',
        message: 'Connected account was not found.',
      });
    }

    const { account, credential } = record;
    const provider = providerRegistry.get(account.platform);
    await provider.disconnect({ account, hasCredential: Boolean(credential) });

    // Soft disconnect: delete encrypted credential, retain connected_accounts row for history FK
    const updated = accountRepo.disconnectAccount(id, workspaceId);

    logService.addLog({
      platform: account.platform,
      mode: account.isMock ? 'mock' : config.publishMode,
      operation: 'Disconnect Account',
      method: 'POST',
      endpoint: `/api/accounts/${account.id}/disconnect`,
      httpStatus: 200,
      outcome: 'success',
      message: `Disconnected ${account.displayName} and deleted encrypted credentials.`,
    });

    return updated;
  }

  return { listAccounts, verifyAccount, disconnectAccount };
}
