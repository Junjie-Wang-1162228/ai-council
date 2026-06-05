import {
  createTopic,
  ensureDefaultTopic,
  listTopics,
} from '../../../lib/council-engine.mjs';
import { requireApiSession } from '../../../lib/api-auth.mjs';
import { recordAuditLog } from '../../../lib/audit-log.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

export async function GET() {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  try {
    await ensureDefaultTopic(auth.userId);
    const topics = await listTopics(auth.userId);

    return Response.json({ topics });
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

  const title = typeof body?.title === 'string' ? body.title.trim() : '';

  if (!title) {
    return Response.json({ error: 'Topic title is required.' }, { status: 400 });
  }

  try {
    await ensureDefaultTopic(auth.userId);
    const topic = await createTopic(auth.userId, title);
    await recordAuditLog({
      actorUserId: auth.userId,
      topicId: topic.id,
      action: 'topic.create',
      entityType: 'topic',
      entityId: topic.id,
      metadata: {
        title: topic.title,
      },
    });

    return Response.json({ topic }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
