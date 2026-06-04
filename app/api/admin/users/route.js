import { requireAdmin } from '../../../../lib/api-auth.mjs';
import { listAdminUsers } from '../../../../lib/admin-users.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function errorResponse(error) {
  return Response.json(
    { error: error.message },
    { status: Number.isInteger(error.status) ? error.status : 500 },
  );
}

export async function GET() {
  const auth = await requireAdmin();

  if (auth.error) {
    return auth.error;
  }

  try {
    const users = await listAdminUsers();

    return Response.json({ users });
  } catch (error) {
    return errorResponse(error);
  }
}
