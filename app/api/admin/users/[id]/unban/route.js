import { requireAdmin } from '../../../../../../lib/api-auth.mjs';
import { setAdminUserBanned } from '../../../../../../lib/admin-users.mjs';
import { recordAuditLog } from '../../../../../../lib/audit-log.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

export async function POST(_request, context) {
  const auth = await requireAdmin();

  if (auth.error) {
    return auth.error;
  }

  const params = await context.params;
  const userId = typeof params?.id === 'string' ? params.id : '';

  try {
    const user = await setAdminUserBanned(userId, false);
    await recordAuditLog({
      actorUserId: auth.userId,
      targetUserId: userId,
      action: 'admin.user.unban',
      entityType: 'user',
      entityId: userId,
    });

    return Response.json({ user });
  } catch (error) {
    return errorResponse(error);
  }
}
