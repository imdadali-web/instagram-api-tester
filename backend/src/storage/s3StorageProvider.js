import { createHash, createHmac } from 'node:crypto';
import path from 'node:path';
import { AppError } from '../middleware/errorMiddleware.js';
import { isPublicHttpsOrigin } from '../config/env.js';

function sha256Hex(value) {
  return createHash('sha256').update(value).digest('hex');
}

function hmacSha256(key, value) {
  return createHmac('sha256', key).update(value).digest();
}

function encodeS3Path(objectKey) {
  return objectKey
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * AWS S3 and S3-compatible HTTPS storage provider implemented with Node crypto SigV4 + native fetch.
 */
export function createS3StorageProvider({ config, fetchImpl = fetch, secretRegistry } = {}) {
  secretRegistry?.register?.(config.s3AccessKeyId);
  secretRegistry?.register?.(config.s3SecretAccessKey);

  const hasCredentials = Boolean(
    config.s3Bucket && config.s3Region && config.s3AccessKeyId && config.s3SecretAccessKey
  );
  const hasPublicBase = isPublicHttpsOrigin(config.s3PublicBaseUrl);
  const isConfigured = Boolean(hasCredentials && hasPublicBase);

  function assertConfigured() {
    if (!hasCredentials || !hasPublicBase) {
      throw new AppError({
        statusCode: 500,
        code: 'STORAGE_ERROR',
        message:
          'S3 storage provider requires S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY, and public HTTPS S3_PUBLIC_BASE_URL.',
        failedStage: 'storage',
      });
    }
  }

  function buildTargetUrl(storageKey) {
    const cleanKey = encodeS3Path(storageKey);
    if (config.s3Endpoint) {
      return `${config.s3Endpoint}/${encodeURIComponent(config.s3Bucket)}/${cleanKey}`;
    }
    return `https://${config.s3Bucket}.s3.${config.s3Region}.amazonaws.com/${cleanKey}`;
  }

  function buildSignedHeaders({ method, targetUrl, payloadHash, contentType = null, now = new Date() }) {
    const parsedUrl = new URL(targetUrl);
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const service = 's3';
    const scope = `${dateStamp}/${config.s3Region}/${service}/aws4_request`;

    const headersToSign = {
      host: parsedUrl.host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (contentType) {
      headersToSign['content-type'] = contentType;
    }

    const sortedKeys = Object.keys(headersToSign).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${headersToSign[k]}\n`).join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalRequest = [
      method.toUpperCase(),
      parsedUrl.pathname,
      '',
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest)].join('\n');

    const kDate = hmacSha256(`AWS4${config.s3SecretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, config.s3Region);
    const kService = hmacSha256(kRegion, service);
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');

    return {
      ...headersToSign,
      Authorization: `AWS4-HMAC-SHA256 Credential=${config.s3AccessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  async function save({ storedFilename, buffer, mimeType }) {
    assertConfigured();
    const storageKey = `uploads/${path.basename(storedFilename)}`;
    const targetUrl = buildTargetUrl(storageKey);
    const payloadHash = sha256Hex(buffer);
    const headers = buildSignedHeaders({
      method: 'PUT',
      targetUrl,
      payloadHash,
      contentType: mimeType,
    });

    let res;
    try {
      res = await fetchImpl(targetUrl, {
        method: 'PUT',
        headers,
        body: buffer,
      });
    } catch {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: 'Failed to reach S3 storage provider during upload.',
        failedStage: 'storage',
      });
    }

    if (!res.ok) {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: `S3 upload failed with HTTP ${res.status}.`,
        failedStage: 'storage',
      });
    }

    return {
      storageKey,
      publicUrl: `${config.s3PublicBaseUrl}/${storageKey}`,
      isPublicHttps: true,
    };
  }

  async function readBuffer({ storageKey }) {
    assertConfigured();
    const targetUrl = buildTargetUrl(storageKey);
    const payloadHash = sha256Hex('');
    const headers = buildSignedHeaders({
      method: 'GET',
      targetUrl,
      payloadHash,
    });

    let res;
    try {
      res = await fetchImpl(targetUrl, {
        method: 'GET',
        headers,
      });
    } catch {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: 'Failed to read media file from S3 storage provider.',
      });
    }

    if (res.status === 404) {
      throw new AppError({
        statusCode: 404,
        code: 'MEDIA_NOT_FOUND',
        message: 'Media file was not found in S3 storage.',
      });
    }

    if (!res.ok) {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: `S3 download failed with HTTP ${res.status}.`,
      });
    }

    return Buffer.from(await res.arrayBuffer());
  }

  async function remove({ storageKey }) {
    assertConfigured();
    const targetUrl = buildTargetUrl(storageKey);
    const payloadHash = sha256Hex('');
    const headers = buildSignedHeaders({
      method: 'DELETE',
      targetUrl,
      payloadHash,
    });

    let res;
    try {
      res = await fetchImpl(targetUrl, {
        method: 'DELETE',
        headers,
      });
    } catch {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: 'Failed to reach S3 storage provider during deletion.',
      });
    }

    if (!res.ok && res.status !== 404) {
      throw new AppError({
        statusCode: 502,
        code: 'STORAGE_ERROR',
        message: `S3 deletion failed with HTTP ${res.status}.`,
      });
    }
  }

  return {
    metadata: {
      id: 's3',
      displayName: 'AWS S3 / S3-Compatible Storage',
      isPublicHttps: isConfigured,
      isConfigured,
    },
    save,
    readBuffer,
    delete: remove,
  };
}
