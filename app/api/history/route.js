import {
  ensureDefaultTopic,
  readTranscript,
} from '../../../lib/council-engine.mjs';
import { requireApiSession } from '../../../lib/api-auth.mjs';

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

export async function GET(request) {
  const auth = await requireApiSession();

  if (auth.error) {
    return auth.error;
  }

  const url = new URL(request.url);
  const role = url.searchParams.get('role') || '';
  const topicId = url.searchParams.get('topicId') || undefined;

  if (!allowedRoles.has(role)) {
    return Response.json({ error: 'Invalid role.' }, { status: 400 });
  }

  try {
    await ensureDefaultTopic(auth.userId);
    const messages = await readTranscript(auth.userId, role, { topicId });

    return Response.json({
      role,
      topicId,
      messages,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
