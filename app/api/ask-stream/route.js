import {
  askRoleStream,
  assertTopicAccess,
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

function createSseStream({
  userId,
  role,
  message,
  topicId,
  withShared,
}) {
  const encoder = new TextEncoder();

  return new ReadableStream({
    async start(controller) {
      let closed = false;

      function send(payload) {
        if (closed) {
          return;
        }

        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      }

      try {
        const result = await askRoleStream(
          {
            userId,
            role,
            message,
            topicId,
            withShared,
          },
          {
            onDelta: (text) => send({ type: 'delta', text }),
          },
        );
        await recordAuditLog({
          actorUserId: userId,
          topicId: result.topicId || topicId,
          action: 'role.ask.stream',
          entityType: 'role',
          entityId: role,
          metadata: {
            withShared,
            model: result.model,
            tokensIn: result.tokensIn,
            tokensOut: result.tokensOut,
          },
        });

        send({
          type: 'done',
          transcriptPath: result.transcriptPath || '',
          tokensIn: result.tokensIn,
          tokensOut: result.tokensOut,
          model: result.model,
        });
      } catch (error) {
        send({
          type: 'error',
          error: error?.message || 'Request failed.',
        });
      } finally {
        closed = true;
        controller.close();
      }
    },
  });
}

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
    const topic = await assertTopicAccess(auth.userId, topicId);
    await checkAndReserve({ userId: auth.userId });

    return new Response(createSseStream({
      userId: auth.userId,
      role,
      message,
      topicId: topic.id,
      withShared,
    }), {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
