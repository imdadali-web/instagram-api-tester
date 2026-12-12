import test from 'node:test';
import assert from 'node:assert/strict';
import { validateFacebookPagePayload, validatePublishPayload } from '../src/utils/validators.js';
import { redactObject, redactText } from '../src/utils/redactor.js';

test('validatePublishPayload rejects empty, malformed, disallowed-scheme, and credentialed URLs', () => {
  assert.equal(validatePublishPayload({ imageUrl: '' }).valid, false);
  assert.equal(validatePublishPayload({ imageUrl: 'not-a-url' }).valid, false);
  assert.equal(validatePublishPayload({ imageUrl: 'file:///C:/pic.jpg' }).valid, false);
  assert.equal(validatePublishPayload({ imageUrl: 'javascript:alert(1)' }).valid, false);
  assert.equal(validatePublishPayload({ imageUrl: 'https://user:pass@example.com/a.jpg' }).valid, false);
});

test('validatePublishPayload accepts valid http/https URLs, optional captions, and enforces 2200 char limit', () => {
  const ok = validatePublishPayload({ imageUrl: '  https://example.com/photo.jpg  ' });
  assert.equal(ok.valid, true);
  assert.equal(ok.value.imageUrl, 'https://example.com/photo.jpg');
  assert.equal(ok.value.caption, '');

  const okHttp = validatePublishPayload({ imageUrl: 'http://example.com/photo.jpg', caption: 'Hi' });
  assert.equal(okHttp.valid, true);

  const tooLong = validatePublishPayload({
    imageUrl: 'https://example.com/photo.jpg',
    caption: 'x'.repeat(2201),
  });
  assert.equal(tooLong.valid, false);
});

test('validateFacebookPagePayload supports text-only, imageUrl, or file upload and rejects empty or conflicting inputs', () => {
  assert.equal(validateFacebookPagePayload({ caption: 'Hello FB' }).valid, true);
  assert.equal(validateFacebookPagePayload({ imageUrl: 'https://example.com/fb.jpg' }).valid, true);
  assert.equal(validateFacebookPagePayload({ caption: '', imageUrl: '' }).valid, false);
  assert.equal(
    validateFacebookPagePayload({
      imageUrl: 'https://example.com/fb.jpg',
      imageFile: { buffer: Buffer.from('x'), mimetype: 'image/jpeg' },
    }).valid,
    false
  );
});

test('redactText and redactObject scrub query secrets, Bearer tokens, sensitive keys, and explicit secrets', () => {
  const secret = 'EAAB_SUPER_SECRET_TOKEN_987';
  const text = redactText(
    `GET /me?access_token=abc123 Authorization: Bearer xyz989 token=${secret}`,
    [secret]
  );
  assert.equal(text.includes('abc123'), false);
  assert.equal(text.includes('xyz989'), false);
  assert.equal(text.includes(secret), false);

  const obj = redactObject(
    {
      access_token: 'tok1',
      ciphertext: 'secret_cipher',
      nested: { Authorization: 'Bearer tok2', safe: 'ok', message: `leak ${secret}` },
    },
    [secret]
  );
  assert.equal(obj.access_token, '[REDACTED]');
  assert.equal(obj.ciphertext, '[REDACTED]');
  assert.equal(obj.nested.Authorization, '[REDACTED]');
  assert.equal(obj.nested.safe, 'ok');
  assert.equal(obj.nested.message.includes(secret), false);
});
