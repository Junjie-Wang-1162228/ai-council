import {
  ensureDefaultTopic,
  readSharedMemory,
  writeSharedMemory,
} from '../../../../../lib/council-engine.mjs';
import { requireApiSession } from '../../../../../lib/api-auth.mjs';
import { recordAuditLog } from '../../../../../lib/audit-log.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

async function topicIdFromContext(context) {
  const params = await context.params;
  return typeof params?.id === 'string' ? params.id : '';
}

export async function GET(request, context) {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  const topicId = await topicIdFromContext(context);

  if (!topicId) {
    return Response.json({ error: 'Topic id is required.' }, { status: 400 });
  }

  try {
    await ensureDefaultTopic(auth.userId);
    const content = await readSharedMemory(auth.userId, topicId);

    return Response.json({ content });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PUT(request, context) {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  const topicId = await topicIdFromContext(context);

  if (!topicId) {
    return Response.json({ error: 'Topic id is required.' }, { status: 400 });
  }

  let body;

  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const content = typeof body?.content === 'string' ? body.content : '';

  try {
    await ensureDefaultTopic(auth.userId);
    const savedContent = await writeSharedMemory(auth.userId, topicId, content);
    await recordAuditLog({
      actorUserId: auth.userId,
      topicId,
      action: 'shared_memory.update',
      entityType: 'shared_memory',
      entityId: topicId,
      metadata: {
        contentLength: savedContent.length,
      },
    });

    return Response.json({
      content: savedContent,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
