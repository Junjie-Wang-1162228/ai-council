import { requireAdmin } from '../../../../../lib/api-auth.mjs';
import {
  deleteAdminUser,
  updateAdminUserQuota,
} from '../../../../../lib/admin-users.mjs';
import { recordAuditLog } from '../../../../../lib/audit-log.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

async function routeUserId(context) {
  const params = await context.params;

  return typeof params?.id === 'string' ? params.id : '';
}

export async function PATCH(request, context) {
  const auth = await requireAdmin();

  if (auth.error) {
    return auth.error;
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: '请求格式无效。' }, { status: 400 });
  }

  try {
    const targetUserId = await routeUserId(context);
    const user = await updateAdminUserQuota(
      targetUserId,
      body?.tokenQuota,
    );
    await recordAuditLog({
      actorUserId: auth.userId,
      targetUserId,
      action: 'admin.user.quota.update',
      entityType: 'user',
      entityId: targetUserId,
      metadata: {
        tokenQuota: user.tokenQuota,
      },
    });

    return Response.json({ user });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(_request, context) {
  const auth = await requireAdmin();

  if (auth.error) {
    return auth.error;
  }

  try {
    const targetUserId = await routeUserId(context);
    const user = await deleteAdminUser(targetUserId);
    await recordAuditLog({
      actorUserId: auth.userId,
      targetUserId,
      action: 'admin.user.delete',
      entityType: 'user',
      entityId: targetUserId,
    });

    return Response.json({ ok: true, user });
  } catch (error) {
    return errorResponse(error);
  }
}
