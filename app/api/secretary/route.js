import {
  askSecretary,
  ensureDefaultTopic,
  readLatestSession,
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

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

export async function GET(request) {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  const url = new URL(request.url);
  const topicId = url.searchParams.get('topicId') || undefined;

  try {
    await ensureDefaultTopic(auth.userId);
    const latestSession = await readLatestSession({
      userId: auth.userId,
      topicId,
    });

    if (!latestSession) {
      return Response.json({
        summary: '',
        sessionPath: '',
      });
    }

    return Response.json({
      summary: latestSession.summary,
      sessionPath: latestSession.sessionPath || '',
    });
  } catch (error) {
    return errorResponse(error);
  }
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

  const instruction = typeof body?.instruction === 'string' ? body.instruction.trim() : '';
  const url = new URL(request.url);
  const topicId = typeof body?.topicId === 'string' && body.topicId.trim()
    ? body.topicId.trim()
    : url.searchParams.get('topicId') || undefined;

  try {
    checkUserRequestCooldown(auth.userId);
    assertInputWithinLimit(instruction);
    await ensureDefaultTopic(auth.userId);
    await checkAndReserve({ userId: auth.userId });
    const result = await askSecretary({
      userId: auth.userId,
      instruction,
      topicId,
    });
    await recordAuditLog({
      actorUserId: auth.userId,
      topicId: result.topicId || topicId || '',
      action: 'secretary.summary.create',
      entityType: 'summary',
      entityId: result.topicId || topicId || '',
      metadata: {
        model: result.model,
        tokensIn: result.tokensIn,
        tokensOut: result.tokensOut,
      },
    });

    return Response.json({
      summary: result.summary,
      sessionPath: result.sessionPath || '',
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      model: result.model,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
