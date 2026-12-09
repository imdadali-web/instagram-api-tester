const SENSITIVE_KEY_PATTERN =
  /^(access_token|accesstoken|metaaccesstoken|token|secret|client_secret|appsecret_proof|password|authorization|cookie)$/i;

const QUERY_SECRET_PATTERN =
  /([?&](?:access_token|client_secret|appsecret_proof|code)=)([^&\s]+)/gi;

const BEARER_PATTERN = /(Bearer\s+)[A-Za-z0-9._\-~+/=]+/gi;

/**
 * Scrubs known credential patterns and explicit secret strings from plain text.
 */
export function redactText(input, extraSecrets = []) {
  if (typeof input !== 'string') {
    return input;
  }

  let output = input
    .replace(QUERY_SECRET_PATTERN, '$1[REDACTED]')
    .replace(BEARER_PATTERN, '$1[REDACTED]');

  for (const secret of extraSecrets) {
    if (typeof secret === 'string' && secret.length >= 4) {
      output = output.split(secret).join('[REDACTED]');
    }
  }

  return output;
}

/**
 * Recursively clones and redacts sensitive fields from objects and arrays.
 */
export function redactObject(value, extraSecrets = [], seen = new WeakSet()) {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === 'string') {
    return redactText(value, extraSecrets);
  }
  if (typeof value !== 'object') {
    return value;
  }
  if (seen.has(value)) {
    return '[Circular]';
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactObject(item, extraSecrets, seen));
  }

  const sanitized = {};
  for (const [key, val] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = redactObject(val, extraSecrets, seen);
    }
  }
  return sanitized;
}
