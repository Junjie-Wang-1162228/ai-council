import assert from 'node:assert/strict';
import test from 'node:test';

import { getAdminStats } from '../lib/admin-stats.mjs';

function createStatsDb({ users = [], usageLogs = [] } = {}) {
  const db = {
    user: {
      async count() {
        return users.length;
      },
      async findMany({ where, select } = {}) {
        const createdAt = where?.createdAt || {};
        return users
          .filter((user) => (
            (!createdAt.gte || user.createdAt >= createdAt.gte)
            && (!createdAt.lt || user.createdAt < createdAt.lt)
          ))
          .map((user) => Object.fromEntries(
            Object.entries(select || {})
              .filter(([, enabled]) => enabled)
              .map(([key]) => [key, user[key]]),
          ));
      },
    },
    usageLog: {
      async findMany({ where, select } = {}) {
        const createdAt = where?.createdAt || {};
        return usageLogs
          .filter((usageLog) => (
            (!createdAt.gte || usageLog.createdAt >= createdAt.gte)
            && (!createdAt.lt || usageLog.createdAt < createdAt.lt)
          ))
          .map((usageLog) => Object.fromEntries(
            Object.entries(select || {})
              .filter(([, enabled]) => enabled)
              .map(([key]) => [key, usageLog[key]]),
          ));
      },
    },
  };

  return db;
}

test('getAdminStats returns four summary cards and seven-day tables in the requested local day window', async () => {
  const db = createStatsDb({
    users: [
      { id: 'u-old', createdAt: new Date('2026-05-27T12:00:00.000Z') },
      { id: 'u-yesterday', createdAt: new Date('2026-06-04T08:00:00.000Z') },
      { id: 'u-today-a', createdAt: new Date('2026-06-05T01:30:00.000Z') },
      { id: 'u-today-b', createdAt: new Date('2026-06-05T22:30:00.000Z') },
    ],
    usageLogs: [
      {
        createdAt: new Date('2026-05-28T04:00:00.000Z'),
        tokensIn: 100,
        tokensOut: 50,
      },
      {
        createdAt: new Date('2026-06-04T10:00:00.000Z'),
        tokensIn: 10,
        tokensOut: 20,
      },
      {
        createdAt: new Date('2026-06-05T02:00:00.000Z'),
        tokensIn: 300,
        tokensOut: 700,
      },
      {
        createdAt: new Date('2026-06-06T00:30:00.000Z'),
        tokensIn: 999,
        tokensOut: 999,
      },
    ],
  });

  const stats = await getAdminStats({
    now: new Date('2026-06-05T12:00:00.000Z'),
    timezoneOffsetMinutes: 0,
  }, { db });

  assert.deepEqual(stats.summary, {
    newUsersToday: 2,
    totalUsers: 4,
    tokensToday: 1000,
    tokensLast7Days: 1030,
  });
  assert.equal(stats.userRows.length, 7);
  assert.deepEqual(stats.userRows.map((row) => row.date), [
    '2026-05-30',
    '2026-05-31',
    '2026-06-01',
    '2026-06-02',
    '2026-06-03',
    '2026-06-04',
    '2026-06-05',
  ]);
  assert.deepEqual(stats.userRows.map((row) => row.newUsers), [0, 0, 0, 0, 0, 1, 2]);
  assert.deepEqual(stats.tokenRows.map((row) => ({
    date: row.date,
    totalTokens: row.totalTokens,
  })), [
    { date: '2026-05-30', totalTokens: 0 },
    { date: '2026-05-31', totalTokens: 0 },
    { date: '2026-06-01', totalTokens: 0 },
    { date: '2026-06-02', totalTokens: 0 },
    { date: '2026-06-03', totalTokens: 0 },
    { date: '2026-06-04', totalTokens: 30 },
    { date: '2026-06-05', totalTokens: 1000 },
  ]);
});
