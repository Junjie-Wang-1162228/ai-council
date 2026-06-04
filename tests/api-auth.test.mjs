import assert from 'node:assert/strict';
import test from 'node:test';

import {
  requireAdmin,
  requireApiSession,
} from '../lib/api-auth.mjs';

function createAuthDb(user) {
  return {
    user: {
      async findUnique({ where, select } = {}) {
        if (!user || where.id !== user.id) {
          return null;
        }

        return Object.fromEntries(
          Object.entries(select || user)
            .filter(([, enabled]) => enabled)
            .map(([key]) => [key, user[key]]),
        );
      },
    },
  };
}

async function responseJson(response) {
  return response.json();
}

test('requireApiSession rejects banned users even when their JWT session is still valid', async () => {
  const auth = await requireApiSession({
    db: createAuthDb({
      id: 'user-a',
      email: 'user@example.com',
      role: 'user',
      banned: true,
    }),
    getSession: async () => ({
      user: {
        id: 'user-a',
        email: 'user@example.com',
        role: 'user',
      },
    }),
  });

  assert.equal(auth.session, null);
  assert.equal(auth.userId, 'user-a');
  assert.equal(auth.error.status, 403);
  assert.deepEqual(await responseJson(auth.error), {
    error: '账号已封禁，请联系管理员',
  });
});

test('requireAdmin uses the current database role and rejects non-admin users', async () => {
  const auth = await requireAdmin({
    db: createAuthDb({
      id: 'user-a',
      email: 'user@example.com',
      role: 'user',
      banned: false,
    }),
    getSession: async () => ({
      user: {
        id: 'user-a',
        email: 'user@example.com',
        role: 'admin',
      },
    }),
  });

  assert.equal(auth.userId, 'user-a');
  assert.equal(auth.error.status, 403);
  assert.deepEqual(await responseJson(auth.error), {
    error: '需要管理员权限。',
  });
});

test('requireAdmin accepts active admin users', async () => {
  const auth = await requireAdmin({
    db: createAuthDb({
      id: 'admin-a',
      email: 'admin@example.com',
      role: 'admin',
      banned: false,
    }),
    getSession: async () => ({
      user: {
        id: 'admin-a',
        email: 'admin@example.com',
        role: 'user',
      },
    }),
  });

  assert.equal(auth.error, null);
  assert.equal(auth.userId, 'admin-a');
  assert.deepEqual(auth.session.user, {
    id: 'admin-a',
    email: 'admin@example.com',
    role: 'admin',
    banned: false,
  });
});
