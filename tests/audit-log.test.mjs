import test from 'node:test';
import assert from 'node:assert/strict';

import {
  listAuditLogs,
  recordAuditLog,
  writeAuditLog,
} from '../lib/audit-log.mjs';

const fixedNow = new Date('2026-06-05T01:02:03.000Z');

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

function matchesWhere(record, where = {}) {
  return Object.entries(where).every(([key, value]) => {
    if (value === undefined) {
      return true;
    }

    return record[key] === value;
  });
}

function createAuditDb() {
  const state = {
    auditLogs: [],
    nextId: 1,
  };

  const db = {
    auditLog: {
      async create({ data, select } = {}) {
        const log = {
          id: data.id || `audit-${state.nextId++}`,
          actorUserId: data.actorUserId || null,
          targetUserId: data.targetUserId || null,
          topicId: data.topicId || null,
          action: data.action,
          entityType: data.entityType,
          entityId: data.entityId || null,
          metadata: data.metadata || '{}',
          createdAt: data.createdAt || new Date(),
        };

        state.auditLogs.push(log);

        return applySelect(log, select);
      },
      async findMany({ where, orderBy, take, select } = {}) {
        const sorted = state.auditLogs
          .filter((log) => matchesWhere(log, where))
          .sort((a, b) => {
            if (orderBy?.createdAt === 'desc') {
              return b.createdAt.getTime() - a.createdAt.getTime();
            }

            return a.createdAt.getTime() - b.createdAt.getTime();
          });

        return sorted.slice(0, take || sorted.length).map((log) => applySelect(log, select));
      },
    },
    state,
  };

  return db;
}

test('writeAuditLog stores structured action metadata as a serialized audit row', async () => {
  const db = createAuditDb();

  const log = await writeAuditLog(
    {
      actorUserId: 'admin-a',
      targetUserId: 'user-a',
      topicId: 'topic-a',
      action: 'admin.user.quota.update',
      entityType: 'user',
      entityId: 'user-a',
      metadata: {
        tokenQuota: 500000,
      },
    },
    {
      db,
      now: () => fixedNow,
    },
  );

  assert.deepEqual(log, {
    id: 'audit-1',
    actorUserId: 'admin-a',
    targetUserId: 'user-a',
    topicId: 'topic-a',
    action: 'admin.user.quota.update',
    entityType: 'user',
    entityId: 'user-a',
    metadata: {
      tokenQuota: 500000,
    },
    createdAt: '2026-06-05T01:02:03.000Z',
  });
  assert.equal(db.state.auditLogs[0].metadata, '{"tokenQuota":500000}');
});

test('listAuditLogs filters by actor and returns newest rows first', async () => {
  const db = createAuditDb();

  await writeAuditLog(
    {
      actorUserId: 'user-a',
      action: 'topic.create',
      entityType: 'topic',
      entityId: 'topic-old',
    },
    {
      db,
      now: () => new Date('2026-06-05T01:00:00.000Z'),
    },
  );
  await writeAuditLog(
    {
      actorUserId: 'user-b',
      action: 'topic.create',
      entityType: 'topic',
      entityId: 'topic-other',
    },
    {
      db,
      now: () => new Date('2026-06-05T01:01:00.000Z'),
    },
  );
  await writeAuditLog(
    {
      actorUserId: 'user-a',
      action: 'shared_memory.update',
      entityType: 'shared_memory',
      entityId: 'topic-new',
    },
    {
      db,
      now: () => new Date('2026-06-05T01:02:00.000Z'),
    },
  );

  const logs = await listAuditLogs({
    actorUserId: 'user-a',
    limit: 10,
  }, { db });

  assert.deepEqual(logs.map((log) => log.action), [
    'shared_memory.update',
    'topic.create',
  ]);
});

test('recordAuditLog returns null instead of throwing when audit storage fails', async () => {
  const brokenDb = {
    auditLog: {
      async create() {
        throw new Error('database is unavailable');
      },
    },
  };

  const log = await recordAuditLog(
    {
      actorUserId: 'user-a',
      action: 'topic.create',
      entityType: 'topic',
      entityId: 'topic-a',
    },
    {
      db: brokenDb,
      onError: () => {},
    },
  );

  assert.equal(log, null);
});
