'use client';

import { signOut } from 'next-auth/react';
import { useEffect, useState } from 'react';

function formatDate(value) {
  if (!value) {
    return '';
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? value : date.toLocaleString('zh-CN');
}

async function responseErrorMessage(response) {
  const text = await response.text();

  if (!text) {
    return '请求失败';
  }

  try {
    const data = JSON.parse(text);
    return data.error || '请求失败';
  } catch {
    return text;
  }
}

export default function AdminPanel({ adminEmail }) {
  const [users, setUsers] = useState([]);
  const [quotaDrafts, setQuotaDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyUserId, setBusyUserId] = useState('');
  const [error, setError] = useState('');

  async function loadUsers() {
    setLoading(true);
    setError('');

    try {
      const response = await fetch('/api/admin/users');
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '读取用户失败');
      }

      const nextUsers = Array.isArray(data.users) ? data.users : [];

      setUsers(nextUsers);
      setQuotaDrafts(Object.fromEntries(
        nextUsers.map((user) => [user.id, String(user.tokenQuota ?? 0)]),
      ));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, []);

  async function saveQuota(userId) {
    setBusyUserId(userId);
    setError('');

    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          tokenQuota: Number(quotaDrafts[userId]),
        }),
      });

      if (!response.ok) {
        throw new Error(await responseErrorMessage(response));
      }

      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyUserId('');
    }
  }

  async function setBanned(userId, banned) {
    setBusyUserId(userId);
    setError('');

    try {
      const action = banned ? 'ban' : 'unban';
      const response = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/${action}`, {
        method: 'POST',
      });

      if (!response.ok) {
        throw new Error(await responseErrorMessage(response));
      }

      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyUserId('');
    }
  }

  async function deleteUser(user) {
    const confirmed = window.confirm(`确认删除用户 ${user.email}？该用户的话题、消息和用量记录会级联删除。`);

    if (!confirmed) {
      return;
    }

    setBusyUserId(user.id);
    setError('');

    try {
      const response = await fetch(`/api/admin/users/${encodeURIComponent(user.id)}`, {
        method: 'DELETE',
      });

      if (!response.ok) {
        throw new Error(await responseErrorMessage(response));
      }

      await loadUsers();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyUserId('');
    }
  }

  return (
    <main className="adminShell">
      <header className="adminTopbar">
        <div>
          <span>Admin</span>
          <h1>用户后台</h1>
        </div>
        <div className="adminAccount">
          <a href="/">返回工作台</a>
          <span>{adminEmail}</span>
          <button type="button" onClick={() => signOut({ callbackUrl: '/login' })}>
            退出
          </button>
        </div>
      </header>

      <section className="adminContent">
        {error ? <div className="adminError">{error}</div> : null}

        <div className="adminTableWrap">
          <table className="adminTable">
            <thead>
              <tr>
                <th>邮箱</th>
                <th>角色</th>
                <th>用量</th>
                <th>配额</th>
                <th>状态</th>
                <th>创建时间</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="7">正在读取用户</td>
                </tr>
              ) : null}

              {!loading && users.length === 0 ? (
                <tr>
                  <td colSpan="7">暂无用户</td>
                </tr>
              ) : null}

              {users.map((user) => {
                const busy = busyUserId === user.id;

                return (
                  <tr key={user.id}>
                    <td>{user.email}</td>
                    <td>{user.role}</td>
                    <td>{user.tokenUsed}</td>
                    <td>
                      <div className="quotaEditor">
                        <input
                          type="number"
                          min="0"
                          value={quotaDrafts[user.id] ?? ''}
                          disabled={busy}
                          onChange={(event) => setQuotaDrafts((current) => ({
                            ...current,
                            [user.id]: event.target.value,
                          }))}
                        />
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => saveQuota(user.id)}
                        >
                          保存
                        </button>
                      </div>
                    </td>
                    <td>
                      <span className={`statusPill${user.banned ? ' banned' : ''}`}>
                        {user.banned ? '已封禁' : '正常'}
                      </span>
                    </td>
                    <td>{formatDate(user.createdAt)}</td>
                    <td>
                      <div className="adminActions">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setBanned(user.id, !user.banned)}
                        >
                          {user.banned ? '解封' : '封禁'}
                        </button>
                        <button
                          type="button"
                          className="danger"
                          disabled={busy}
                          onClick={() => deleteUser(user)}
                        >
                          删除
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
