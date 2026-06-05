import { requireAdmin } from '../../../../lib/api-auth.mjs';
import { getAdminStats } from '../../../../lib/admin-stats.mjs';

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
  const timezoneOffsetMinutes = Number(url.searchParams.get('timezoneOffsetMinutes') || 0);

  try {
    const stats = await getAdminStats({
      timezoneOffsetMinutes,
    });

    return Response.json({ stats });
  } catch (error) {
    return errorResponse(error);
  }
}
