import { requireApiSession } from '../../../lib/api-auth.mjs';
import { prisma } from '../../../lib/prisma.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  const user = await prisma.user.findUnique({
    where: {
      id: auth.userId,
    },
    select: {
      tokenUsed: true,
      tokenQuota: true,
    },
  });

  if (!user) {
    return Response.json({ error: '请先登录。' }, { status: 401 });
  }

  return Response.json({
    tokenUsed: user.tokenUsed,
    tokenQuota: user.tokenQuota,
  });
}
