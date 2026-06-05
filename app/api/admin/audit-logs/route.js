import { requireAdmin } from '../../../../lib/api-auth.mjs';
import { listAuditLogs } from '../../../../lib/audit-log.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

export async function GET(request) {
  const auth = await requireAdmin();

  if (auth.error) {
    return auth.error;
  }

  const url = new URL(request.url);
  const limit = Number(url.searchParams.get('limit') || 50);

  try {
    const logs = await listAuditLogs({ limit });

    return Response.json({ logs });
  } catch (error) {
    return errorResponse(error);
  }
}
