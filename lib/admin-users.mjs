import { prisma } from './prisma.mjs';

function createStatusError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function normalizeUserId(userId) {
  if (typeof userId !== 'string' || !userId.trim()) {
    throw createStatusError('用户不存在', 404);
  }

  return userId.trim();
}

function serializeUser(user) {
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    tokenUsed: user.tokenUsed,
    tokenQuota: user.tokenQuota,
    banned: Boolean(user.banned),
    createdAt: user.createdAt instanceof Date
      ? user.createdAt.toISOString()
      : new Date(user.createdAt).toISOString(),
  };
}

const userSelect = {
  id: true,
  email: true,
  role: true,
  tokenUsed: true,
  tokenQuota: true,
  banned: true,
  createdAt: true,
};

export async function listAdminUsers({
  db = prisma,
} = {}) {
  const users = await db.user.findMany({
    orderBy: {
      createdAt: 'desc',
    },
    select: userSelect,
  });

  return users.map(serializeUser);
}

export async function updateAdminUserQuota(
  userId,
  tokenQuota,
  {
    db = prisma,
  } = {},
) {
  const resolvedUserId = normalizeUserId(userId);
  const numericQuota = Number(tokenQuota);

  if (!Number.isInteger(numericQuota) || numericQuota < 0) {
    throw createStatusError('配额必须是非负整数', 400);
  }

  const user = await db.user.update({
    where: {
      id: resolvedUserId,
    },
    data: {
      tokenQuota: numericQuota,
    },
    select: userSelect,
  });

  return serializeUser(user);
}

export async function setAdminUserBanned(
  userId,
  banned,
  {
    db = prisma,
  } = {},
) {
  const user = await db.user.update({
    where: {
      id: normalizeUserId(userId),
    },
    data: {
      banned: Boolean(banned),
    },
    select: userSelect,
  });

  return serializeUser(user);
}

export async function deleteAdminUser(
  userId,
  {
    db = prisma,
  } = {},
) {
  const user = await db.user.delete({
    where: {
      id: normalizeUserId(userId),
    },
    select: {
      id: true,
    },
  });

  return {
    id: user.id,
  };
}
