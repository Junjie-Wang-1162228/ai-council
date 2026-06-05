import { prisma } from './prisma.mjs';

const auditLogSelect = {
  id: true,
  actorUserId: true,
  targetUserId: true,
  topicId: true,
  action: true,
  entityType: true,
  entityId: true,
  metadata: true,
  createdAt: true,
};

function requiredText(value, label) {
  const trimmed = typeof value === 'string' ? value.trim() : '';

  if (!trimmed) {
    throw new Error(`${label} is required.`);
  }

  return trimmed;
}

function optionalText(value) {
  const trimmed = typeof value === 'string' ? value.trim() : '';

  return trimmed || null;
}

function toIsoString(value) {
  if (!value) {
    return '';
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  const parsed = new Date(value);

  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function serializeMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return '{}';
  }

  return JSON.stringify(metadata);
}

function parseMetadata(metadata) {
  if (typeof metadata !== 'string' || !metadata.trim()) {
    return {};
  }

  try {
    const parsed = JSON.parse(metadata);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function serializeAuditLog(log) {
  return {
    id: log.id,
    actorUserId: log.actorUserId || null,
    targetUserId: log.targetUserId || null,
    topicId: log.topicId || null,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId || null,
    metadata: parseMetadata(log.metadata),
    createdAt: toIsoString(log.createdAt),
  };
}

function clampLimit(limit) {
  const numericLimit = Number(limit);

  if (!Number.isInteger(numericLimit) || numericLimit <= 0) {
    return 50;
  }

  return Math.min(numericLimit, 200);
}

export async function writeAuditLog(
  {
    actorUserId = '',
    targetUserId = '',
    topicId = '',
    action,
    entityType,
    entityId = '',
    metadata = {},
  },
  {
    db = prisma,
    now = () => new Date(),
  } = {},
) {
  const log = await db.auditLog.create({
    data: {
      actorUserId: optionalText(actorUserId),
      targetUserId: optionalText(targetUserId),
      topicId: optionalText(topicId),
      action: requiredText(action, 'Action'),
      entityType: requiredText(entityType, 'Entity type'),
      entityId: optionalText(entityId),
      metadata: serializeMetadata(metadata),
      createdAt: now(),
    },
    select: auditLogSelect,
  });

  return serializeAuditLog(log);
}

export async function recordAuditLog(entry, {
  db = prisma,
  now = () => new Date(),
  onError = console.error,
} = {}) {
  try {
    return await writeAuditLog(entry, { db, now });
  } catch (error) {
    onError?.('Audit log write failed:', error);
    return null;
  }
}

export async function listAuditLogs(
  {
    actorUserId = '',
    targetUserId = '',
    topicId = '',
    limit = 50,
  } = {},
  {
    db = prisma,
  } = {},
) {
  const where = Object.fromEntries(
    Object.entries({
      actorUserId: optionalText(actorUserId) || undefined,
      targetUserId: optionalText(targetUserId) || undefined,
      topicId: optionalText(topicId) || undefined,
    }).filter(([, value]) => value !== undefined),
  );
  const logs = await db.auditLog.findMany({
    where,
    orderBy: {
      createdAt: 'desc',
    },
    take: clampLimit(limit),
    select: auditLogSelect,
  });

  return logs.map(serializeAuditLog);
}
