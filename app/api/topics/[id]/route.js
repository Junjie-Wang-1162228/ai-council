import {
  deleteTopic,
  ensureDefaultTopic,
} from '../../../../lib/council-engine.mjs';
import { requireApiSession } from '../../../../lib/api-auth.mjs';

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

    return Response.json({ ok: true, id: topicId });
  } catch (error) {
    return errorResponse(error);
  }
}
