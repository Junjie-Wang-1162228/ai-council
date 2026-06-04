import { redirect } from 'next/navigation';

import { requireAdmin } from '../../lib/api-auth.mjs';
import AdminPanel from './admin-panel.js';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const auth = await requireAdmin();

  if (auth.error?.status === 401) {
    redirect('/login');
  }

  if (auth.error) {
    return (
      <main className="adminShell">
        <section className="adminForbidden">
          <span>403</span>
          <h1>需要管理员权限</h1>
          <p>当前账号不能访问后台。</p>
        </section>
      </main>
    );
  }

  return <AdminPanel adminEmail={auth.session.user.email} />;
}
