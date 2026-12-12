import { scryptSync, timingSafeEqual } from 'node:crypto';
import { AppError } from '../middleware/errorMiddleware.js';

function verifyScryptHash(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 2) {
    return false;
  }
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) {
      return false;
    }
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

/**
 * Single-admin authentication service protecting the shared workspace.
 */
export function createAdminAuthService({ config, sessionRepo }) {
  function login({ username, password }) {
    if (!config.adminPasswordHash) {
      throw new AppError({
        statusCode: 500,
        code: 'CONFIG_ERROR',
        message: 'Admin authentication is not configured (ADMIN_PASSWORD_HASH is missing).',
      });
    }

    const inputUser = typeof username === 'string' ? username.trim() : '';
    const userMatches =
      inputUser.length > 0 &&
      inputUser.length === config.adminUsername.length &&
      timingSafeEqual(Buffer.from(inputUser, 'utf8'), Buffer.from(config.adminUsername, 'utf8'));

    const passMatches = verifyScryptHash(password, config.adminPasswordHash);

    if (!userMatches || !passMatches) {
      throw new AppError({
        statusCode: 401,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid admin username or password.',
      });
    }

    return sessionRepo.createSession({
      username: config.adminUsername,
      workspaceId: 'default',
    });
  }

  function validateSession(sessionId) {
    return sessionRepo.getValidSession(sessionId);
  }

  function logout(sessionId) {
    sessionRepo.deleteSession(sessionId);
  }

  return { login, validateSession, logout };
}
