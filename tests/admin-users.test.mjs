import assert from 'node:assert/strict';
import test from 'node:test';

import {
  deleteAdminUser,
  listAdminUsers,
  setAdminUserBanned,
  updateAdminUserQuota,
} from '../lib/admin-users.mjs';

function applySelect(record, select) {
  if (!record) {
    return null;
  }

  if (!select) {
    return { ...record };
  }

  return Object.fromEntries(
    Object.entries(select)
      .filter(([, enabled]) => enabled)
      .map(([key]) => [key, record[key]]),
  );
}

function createAdminUsersDb(users) {
  const state = {
    users: users.map((user) => ({ ...user })),
  };
  const db = {
    user: {
      async findMany({ orderBy, select } = {}) {
        const rows = [...state.users];

        if (orderBy?.createdAt === 'desc') {
          rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        }

        return rows.map((user) => applySelect(user, select));
      },
      async update({ where, data, select } = {}) {
        const user = state.users.find((candidate) => candidate.id === where.id);

        if (!user) {
          throw new Error(`Missing user ${where.id}`);
        }

        Object.assign(user, data);

        return applySelect(user, select);
      },
      async delete({ where, select } = {}) {
        const index = state.users.findIndex((candidate) => candidate.id === where.id);

        if (index === -1) {
          throw new Error(`Missing user ${where.id}`);
        }

        const [user] = state.users.splice(index, 1);

        return applySelect(user, select);
      },
    },
    state,
  };

  return db;
}

test('listAdminUsers returns public user fields including banned status', async () => {
  const db = createAdminUsersDb([
    {
      id: 'user-a',
      email: 'a@example.com',
      passwordHash: 'must-not-leak',
      role: 'user',
      tokenUsed: 10,
      tokenQuota: 500000,
      banned: false,
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
    },
  ]);

  assert.deepEqual(await listAdminUsers({ db }), [
    {
      id: 'user-a',
      email: 'a@example.com',
      role: 'user',
      tokenUsed: 10,
      tokenQuota: 500000,
      banned: false,
      createdAt: '2026-06-01T00:00:00.000Z',
    },
  ]);
});

test('updateAdminUserQuota requires a non-negative integer and updates tokenQuota', async () => {
  const db = createAdminUsersDb([
    {
      id: 'user-a',
      email: 'a@example.com',
      role: 'user',
      tokenUsed: 10,
      tokenQuota: 500000,
      banned: false,
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
    },
  ]);

  await assert.rejects(
    updateAdminUserQuota('user-a', 1.5, { db }),
    (error) => {
      assert.equal(error.status, 400);
      assert.equal(error.message, '配额必须是非负整数');
      return true;
    },
  );

  const user = await updateAdminUserQuota('user-a', 750000, { db });

  assert.equal(user.tokenQuota, 750000);
  assert.equal(db.state.users[0].tokenQuota, 750000);
});

test('setAdminUserBanned toggles banned and deleteAdminUser removes the user', async () => {
  const db = createAdminUsersDb([
    {
      id: 'user-a',
      email: 'a@example.com',
      role: 'user',
      tokenUsed: 10,
      tokenQuota: 500000,
      banned: false,
      createdAt: new Date('2026-06-01T00:00:00.000Z'),
    },
  ]);

  assert.equal((await setAdminUserBanned('user-a', true, { db })).banned, true);
  assert.equal(db.state.users[0].banned, true);

  assert.deepEqual(await deleteAdminUser('user-a', { db }), {
    id: 'user-a',
  });
  assert.deepEqual(db.state.users, []);
});
