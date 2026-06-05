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

function formatNumber(value) {
  return new Intl.NumberFormat('zh-CN').format(Number.isFinite(value) ? value : 0);
}

function formatAuditMetadata(metadata) {
  if (!metadata || typeof metadata !== 'object' || Object.keys(metadata).length === 0) {
    return '-';
  }

  return JSON.stringify(metadata);
}

function emptyStats() {
  return {
    summary: {
      newUsersToday: 0,
      totalUsers: 0,
      tokensToday: 0,
      tokensLast7Days: 0,
    },
    userRows: [],
    tokenRows: [],
  };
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
  const [auditLogs, setAuditLogs] = useState([]);
  const [stats, setStats] = useState(() => emptyStats());
  const [quotaDrafts, setQuotaDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [auditLoading, setAuditLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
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

  async function loadStats() {
    setStatsLoading(true);

    try {
      const timezoneOffsetMinutes = new Date().getTimezoneOffset();
      const params = new URLSearchParams({
        timezoneOffsetMinutes: String(timezoneOffsetMinutes),
      });
      const response = await fetch(`/api/admin/stats?${params.toString()}`);
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '读取统计数据失败');
      }

      setStats(data.stats || emptyStats());
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setStatsLoading(false);
    }
  }

  async function loadAuditLogs() {
    setAuditLoading(true);

    try {
      const response = await fetch('/api/admin/audit-logs?limit=30');
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '读取审计日志失败');
      }

      setAuditLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setAuditLoading(false);
    }
  }

  useEffect(() => {
    loadStats();
    loadUsers();
    loadAuditLogs();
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

      await loadStats();
      await loadUsers();
      await loadAuditLogs();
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

      await loadStats();
      await loadUsers();
      await loadAuditLogs();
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

      await loadStats();
      await loadUsers();
      await loadAuditLogs();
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

        <section className="adminStatsGrid" aria-label="后台统计">
          <article className="adminStatCard">
            <span>今日新增用户</span>
            <strong>{statsLoading ? '-' : formatNumber(stats.summary.newUsersToday)}</strong>
            <small>按当前浏览器时区统计</small>
          </article>
          <article className="adminStatCard">
            <span>总用户数</span>
            <strong>{statsLoading ? '-' : formatNumber(stats.summary.totalUsers)}</strong>
            <small>包含普通用户和管理员</small>
          </article>
          <article className="adminStatCard">
            <span>今日 Token 消耗</span>
            <strong>{statsLoading ? '-' : formatNumber(stats.summary.tokensToday)}</strong>
            <small>tokensIn + tokensOut</small>
          </article>
          <article className="adminStatCard">
            <span>近 7 日 Token 消耗</span>
            <strong>{statsLoading ? '-' : formatNumber(stats.summary.tokensLast7Days)}</strong>
            <small>近 7 个自然日总和</small>
          </article>
        </section>

        <section className="adminMetricsGrid" aria-label="近 7 日趋势">
          <div className="adminMetricPanel">
            <div className="adminSectionHeader compact">
              <div>
                <span>Users</span>
                <h2>近 7 日新增用户</h2>
              </div>
              <button type="button" onClick={loadStats} disabled={statsLoading}>
                刷新
              </button>
            </div>
            <table className="adminMetricTable">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>新增用户</th>
                </tr>
              </thead>
              <tbody>
                {statsLoading ? (
                  <tr>
                    <td colSpan="2">正在读取统计</td>
                  </tr>
                ) : null}
                {!statsLoading && stats.userRows.map((row) => (
                  <tr key={row.date}>
                    <td>{row.date}</td>
                    <td>{formatNumber(row.newUsers)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="adminMetricPanel">
            <div className="adminSectionHeader compact">
              <div>
                <span>Tokens</span>
                <h2>近 7 日 Token 消耗</h2>
              </div>
            </div>
            <table className="adminMetricTable">
              <thead>
                <tr>
                  <th>日期</th>
                  <th>输入</th>
                  <th>输出</th>
                  <th>总计</th>
                </tr>
              </thead>
              <tbody>
                {statsLoading ? (
                  <tr>
                    <td colSpan="4">正在读取统计</td>
                  </tr>
                ) : null}
                {!statsLoading && stats.tokenRows.map((row) => (
                  <tr key={row.date}>
                    <td>{row.date}</td>
                    <td>{formatNumber(row.tokensIn)}</td>
                    <td>{formatNumber(row.tokensOut)}</td>
                    <td>{formatNumber(row.totalTokens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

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

        <div className="adminSectionHeader">
          <div>
            <span>Audit</span>
            <h2>最近审计日志</h2>
          </div>
          <button
            type="button"
            onClick={loadAuditLogs}
            disabled={auditLoading}
          >
            刷新
          </button>
        </div>

        <div className="adminTableWrap">
          <table className="adminTable auditTable">
            <thead>
              <tr>
                <th>时间</th>
                <th>动作</th>
                <th>操作者</th>
                <th>对象</th>
                <th>话题</th>
                <th>元数据</th>
              </tr>
            </thead>
            <tbody>
              {auditLoading ? (
                <tr>
                  <td colSpan="6">正在读取审计日志</td>
                </tr>
              ) : null}

              {!auditLoading && auditLogs.length === 0 ? (
                <tr>
                  <td colSpan="6">暂无审计日志</td>
                </tr>
              ) : null}

              {auditLogs.map((log) => (
                <tr key={log.id}>
                  <td>{formatDate(log.createdAt)}</td>
                  <td>{log.action}</td>
                  <td>{log.actorUserId || '-'}</td>
                  <td>
                    {log.entityType}
                    {log.entityId ? ` / ${log.entityId}` : ''}
                  </td>
                  <td>{log.topicId || '-'}</td>
                  <td className="auditMeta">{formatAuditMetadata(log.metadata)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}
