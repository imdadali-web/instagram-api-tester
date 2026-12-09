import { redactText } from './redactor.js';

/**
 * Performs an HTTP JSON request with an explicit AbortController timeout.
 * Never returns raw authorization headers or sensitive URL query strings in errors.
 */
export async function requestJson(
  url,
  { method = 'GET', headers = {}, body, timeoutMs = 20000, fetchImpl = fetch, secrets = [] } = {}
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method,
      headers,
      body,
      signal: controller.signal,
    });

    const rawText = await response.text();
    let parsed = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { raw: redactText(rawText.slice(0, 300), secrets) };
      }
    }

    const upstreamErrorMessage =
      parsed?.error?.message ||
      parsed?.message ||
      (!response.ok ? `Upstream request failed with HTTP ${response.status}` : null);

    return {
      ok: response.ok,
      status: response.status,
      data: parsed,
      errorMessage: upstreamErrorMessage ? redactText(String(upstreamErrorMessage), secrets) : null,
      isTimeout: false,
    };
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    const message = isTimeout
      ? `Upstream Meta API request timed out after ${timeoutMs}ms`
      : redactText(err?.message || 'Network error while contacting upstream API', secrets);

    return {
      ok: false,
      status: isTimeout ? 504 : 502,
      data: null,
      errorMessage: message,
      isTimeout,
    };
  } finally {
    clearTimeout(timer);
  }
}
