import {
  deleteTopic,
  ensureDefaultTopic,
  updateTopicTitle,
} from '../../../../lib/council-engine.mjs';
import { requireApiSession } from '../../../../lib/api-auth.mjs';
import { recordAuditLog } from '../../../../lib/audit-log.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

export async function DELETE(request, context) {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  const params = await context.params;
  const topicId = typeof params?.id === 'string' ? params.id : '';

  if (!topicId) {
    return Response.json({ error: 'Topic id is required.' }, { status: 400 });
  }

  try {
    await ensureDefaultTopic(auth.userId);
    await deleteTopic(auth.userId, topicId);
    await recordAuditLog({
      actorUserId: auth.userId,
      topicId,
      action: 'topic.delete',
      entityType: 'topic',
      entityId: topicId,
    });

    return Response.json({ ok: true, id: topicId });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request, context) {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  const params = await context.params;
  const topicId = typeof params?.id === 'string' ? params.id : '';

  if (!topicId) {
    return Response.json({ error: 'Topic id is required.' }, { status: 400 });
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const title = typeof body?.title === 'string' ? body.title.trim() : '';

  if (!title) {
    return Response.json({ error: 'Topic title is required.' }, { status: 400 });
  }

  try {
    await ensureDefaultTopic(auth.userId);
    const topic = await updateTopicTitle(auth.userId, topicId, title);
    await recordAuditLog({
      actorUserId: auth.userId,
      topicId: topic.id,
      action: 'topic.rename',
      entityType: 'topic',
      entityId: topic.id,
      metadata: {
        title: topic.title,
      },
    });

    return Response.json({ topic });
  } catch (error) {
    return errorResponse(error);
  }
}
