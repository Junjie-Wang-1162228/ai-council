'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export default function RegisterPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');

    if (password !== confirmPassword) {
      setError('两次输入的密码不一致。');
      setSubmitting(false);
      return;
    }

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || '注册失败。');
      }

      router.push('/login?registered=1');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="authShell">
      <form className="authPanel" onSubmit={handleSubmit}>
        <div className="authHeader">
          <span className="authBrand">AI 会议</span>
          <h1>注册</h1>
          <p>创建账号后即可开始一个独立话题。</p>
        </div>

        {error ? <p className="authError">{error}</p> : null}

        <label className="authField">
          <span>邮箱</span>
          <input
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>

        <label className="authField">
          <span>密码</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          <small>密码至少 8 位，且必须包含字母和数字。</small>
        </label>

        <label className="authField">
          <span>确认密码</span>
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            required
          />
        </label>

        <button className="authSubmit" type="submit" disabled={submitting}>
          {submitting ? '注册中...' : '注册'}
        </button>

        <p className="authSwitch">
          已有账号？<Link href="/login">去登录</Link>
        </p>
      </form>
    </main>
  );
}
