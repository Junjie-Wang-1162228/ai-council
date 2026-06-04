import assert from 'node:assert/strict';
import test from 'node:test';

import {
  authCredentialsSchema,
  passwordSchema,
} from '../lib/validation.mjs';

test('authCredentialsSchema normalizes valid email and accepts password with letters and digits', () => {
  const result = authCredentialsSchema.safeParse({
    email: ' USER@Example.COM ',
    password: 'abc12345',
  });

  assert.equal(result.success, true);
  assert.deepEqual(result.data, {
    email: 'user@example.com',
    password: 'abc12345',
  });
});

test('authCredentialsSchema rejects malformed emails with a Chinese message', () => {
  const result = authCredentialsSchema.safeParse({
    email: 'not-an-email',
    password: 'abc12345',
  });

  assert.equal(result.success, false);
  assert.equal(result.error.issues[0].message, '请输入有效邮箱。');
});

test('passwordSchema requires at least 8 characters with letters and numbers', () => {
  for (const password of ['abc123', 'abcdefgh', '12345678']) {
    const result = passwordSchema.safeParse(password);

    assert.equal(result.success, false);
    assert.equal(result.error.issues[0].message, '密码至少 8 位，且必须包含字母和数字。');
  }
});
