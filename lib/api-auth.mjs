import { prisma } from './prisma.mjs';

async function defaultGetSession() {
  const { getServerAuthSession } = await import('./auth.mjs');

  return getServerAuthSession();
}

function jsonError(error, status) {
  return Response.json({ error }, { status });
}

export async function requireApiSession({
  getSession = defaultGetSession,
  db = prisma,
} = {}) {
  const session = await getSession();

  if (!session?.user?.id) {
    return {
      error: jsonError('请先登录。', 401),
      session: null,
    };
  }

  const user = await db.user.findUnique({
    where: {
      id: session.user.id,
    },
    select: {
      id: true,
      email: true,
      role: true,
      banned: true,
    },
  });

  if (!user) {
    return {
      error: jsonError('请先登录。', 401),
      session: null,
      userId: session.user.id,
    };
  }

  if (user.banned) {
    return {
      error: jsonError('账号已封禁，请联系管理员', 403),
      session: null,
      userId: user.id,
    };
  }

  const resolvedSession = {
    ...session,
    user: {
      ...session.user,
      id: user.id,
      email: user.email,
      role: user.role,
      banned: user.banned,
    },
  };

  return {
    error: null,
    session: resolvedSession,
    userId: user.id,
    user,
  };
}

export async function requireAdmin(options = {}) {
  const auth = await requireApiSession(options);

  if (auth.error) {
    return auth;
  }

  if (auth.session.user.role !== 'admin') {
    return {
      error: jsonError('需要管理员权限。', 403),
      session: auth.session,
      userId: auth.userId,
      user: auth.user,
    };
  }

  return auth;
}
