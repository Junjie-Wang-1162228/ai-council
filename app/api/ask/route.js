import {
  askRole,
  ensureDefaultTopic,
} from '../../../lib/council-engine.mjs';
import { requireApiSession } from '../../../lib/api-auth.mjs';
import { recordAuditLog } from '../../../lib/audit-log.mjs';
import {
  assertInputWithinLimit,
  checkAndReserve,
  checkUserRequestCooldown,
} from '../../../lib/quota.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const allowedRoles = new Set([
  'contrarian',
  'first-principles',
  'expansionist',
  'outsider',
]);

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

export async function POST(request) {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const role = typeof body?.role === 'string' ? body.role : '';
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  const url = new URL(request.url);
  const topicId = typeof body?.topicId === 'string' && body.topicId.trim()
    ? body.topicId.trim()
    : url.searchParams.get('topicId') || undefined;
  const withShared = role === 'outsider' && body?.withShared === true;

  if (!allowedRoles.has(role)) {
    return Response.json({ error: 'Invalid role.' }, { status: 400 });
  }

  if (!message) {
    return Response.json({ error: 'Message is required.' }, { status: 400 });
  }

  try {
    checkUserRequestCooldown(auth.userId, { scope: role });
    assertInputWithinLimit(message);
    await ensureDefaultTopic(auth.userId);
    await checkAndReserve({ userId: auth.userId });
    const result = await askRole({
      userId: auth.userId,
      role,
      message,
      withShared,
      topicId,
    });
    await recordAuditLog({
      actorUserId: auth.userId,
      topicId: result.topicId || topicId || '',
      action: 'role.ask',
      entityType: 'role',
      entityId: role,
      metadata: {
        withShared,
        model: result.model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
      },
    });

    return Response.json({
      answer: result.answer,
      transcriptPath: result.transcriptPath || '',
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      model: result.model,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
