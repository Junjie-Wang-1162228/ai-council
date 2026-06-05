import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assertInputWithinLimit,
  assertSharedMemoryWithinLimit,
  checkAndReserve,
  checkUserRequestCooldown,
  commitUsage,
  createRequestCooldown,
  createTokenBudgetReservations,
  estimateInputTokens,
  SHARED_MEMORY_TOKEN_LIMIT,
} from '../lib/quota.mjs';

function createQuotaDb(user) {
  const state = {
    user: { ...user },
    usageLogs: [],
  };
  const db = {
    user: {
      async findUnique({ where, select } = {}) {
        if (where.id !== state.user.id) {
          return null;
        }

        return Object.fromEntries(
          Object.entries(select || state.user)
            .filter(([, enabled]) => enabled)
            .map(([key]) => [key, state.user[key]]),
        );
      },
      async update({ where, data, select } = {}) {
        if (where.id !== state.user.id) {
          throw new Error(`Missing user ${where.id}`);
        }

        if (data.tokenUsed?.increment) {
          state.user.tokenUsed += data.tokenUsed.increment;
        }

        Object.assign(state.user, Object.fromEntries(
          Object.entries(data).filter(([, value]) => typeof value !== 'object'),
        ));

        return Object.fromEntries(
          Object.entries(select || state.user)
            .filter(([, enabled]) => enabled)
            .map(([key]) => [key, state.user[key]]),
        );
      },
    },
    usageLog: {
      async create({ data } = {}) {
        const log = { id: `usage-${state.usageLogs.length + 1}`, ...data };
        state.usageLogs.push(log);
        return log;
      },
    },
    async $transaction(callback) {
      return callback(db);
    },
    state,
  };

  return db;
}

test('estimateInputTokens treats CJK text conservatively and assertInputWithinLimit rejects oversize input', () => {
  assert.equal(estimateInputTokens('字'.repeat(4000)), 4000);
  assert.equal(estimateInputTokens('hello world'), 3);

  assert.doesNotThrow(() => assertInputWithinLimit('字'.repeat(4000)));
  assert.throws(
    () => assertInputWithinLimit('字'.repeat(4001)),
    (error) => {
      assert.equal(error.status, 413);
      assert.equal(error.message, '单条消息过长');
      return true;
    },
  );
});

test('assertSharedMemoryWithinLimit rejects oversized shared background', () => {
  assert.doesNotThrow(() => assertSharedMemoryWithinLimit('字'.repeat(SHARED_MEMORY_TOKEN_LIMIT)));
  assert.throws(
    () => assertSharedMemoryWithinLimit('字'.repeat(SHARED_MEMORY_TOKEN_LIMIT + 1)),
    (error) => {
      assert.equal(error.status, 413);
      assert.equal(error.message, `共享背景过长，请控制在 ${SHARED_MEMORY_TOKEN_LIMIT} 个估算 token 内。`);
      return true;
    },
  );
});

test('createRequestCooldown rejects repeat user requests inside the cooldown window', () => {
  let now = 1000;
  const cooldown = createRequestCooldown({
    cooldownMs: 3000,
    now: () => now,
  });

  assert.deepEqual(cooldown.check('user-a'), {
    allowed: true,
    retryAfterMs: 0,
  });

  now = 3999;

  assert.deepEqual(cooldown.check('user-a'), {
    allowed: false,
    retryAfterMs: 1,
  });

  assert.equal(cooldown.check('user-b').allowed, true);

  now = 4000;

  assert.deepEqual(cooldown.check('user-a'), {
    allowed: true,
    retryAfterMs: 0,
  });
});

test('checkUserRequestCooldown can isolate cooldown by role scope', () => {
  const cooldown = createRequestCooldown({
    cooldownMs: 3000,
    now: () => 1000,
  });

  assert.doesNotThrow(() => checkUserRequestCooldown('user-a', {
    cooldown,
    scope: 'contrarian',
  }));
  assert.doesNotThrow(() => checkUserRequestCooldown('user-a', {
    cooldown,
    scope: 'outsider',
  }));

  assert.throws(
    () => checkUserRequestCooldown('user-a', {
      cooldown,
      scope: 'contrarian',
    }),
    (error) => {
      assert.equal(error.status, 429);
      assert.equal(error.message, '请稍候再试');
      return true;
    },
  );
});

test('checkAndReserve rejects banned users and users with exhausted quota', async () => {
  const bannedDb = createQuotaDb({
    id: 'user-a',
    tokenUsed: 0,
    tokenQuota: 10,
    banned: true,
  });

  await assert.rejects(
    checkAndReserve({ userId: 'user-a', db: bannedDb }),
    (error) => {
      assert.equal(error.status, 403);
      assert.equal(error.message, '账号已封禁，请联系管理员');
      return true;
    },
  );

  const exhaustedDb = createQuotaDb({
    id: 'user-b',
    tokenUsed: 10,
    tokenQuota: 10,
    banned: false,
  });

  await assert.rejects(
    checkAndReserve({ userId: 'user-b', db: exhaustedDb }),
    (error) => {
      assert.equal(error.status, 402);
      assert.equal(error.message, '额度不足，请联系管理员');
      return true;
    },
  );
});

test('checkAndReserve counts in-flight token reservations against remaining quota', async () => {
  const db = createQuotaDb({
    id: 'user-a',
    tokenUsed: 90,
    tokenQuota: 100,
    banned: false,
  });
  const reservations = createTokenBudgetReservations();
  const first = await checkAndReserve({
    userId: 'user-a',
    reserveTokens: 8,
    reservations,
    db,
  });

  assert.equal(reservations.reservedForUser('user-a'), 8);
  await assert.rejects(
    checkAndReserve({
      userId: 'user-a',
      reserveTokens: 3,
      reservations,
      db,
    }),
    (error) => {
      assert.equal(error.status, 402);
      assert.equal(error.message, '额度不足，请联系管理员');
      return true;
    },
  );

  first.releaseReservedTokens();

  assert.equal(reservations.reservedForUser('user-a'), 0);
  await assert.doesNotReject(checkAndReserve({
    userId: 'user-a',
    reserveTokens: 3,
    reservations,
    db,
  }));
});

test('commitUsage increments tokenUsed and writes a UsageLog row transactionally', async () => {
  const db = createQuotaDb({
    id: 'user-a',
    tokenUsed: 20,
    tokenQuota: 1000,
    banned: false,
  });

  const result = await commitUsage({
    userId: 'user-a',
    topicId: 'topic-a',
    model: 'deepseek-chat',
    tokensIn: 12,
    tokensOut: 8,
    db,
  });

  assert.equal(result.tokenUsed, 40);
  assert.equal(db.state.user.tokenUsed, 40);
  assert.deepEqual(db.state.usageLogs, [
    {
      id: 'usage-1',
      userId: 'user-a',
      topicId: 'topic-a',
      model: 'deepseek-chat',
      tokensIn: 12,
      tokensOut: 8,
    },
  ]);
});
