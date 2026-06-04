'use client';

import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

export default function LoginPage() {
  const router = useRouter();
  const [callbackUrl, setCallbackUrl] = useState('/');
  const [registered, setRegistered] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setCallbackUrl(params.get('callbackUrl') || '/');
    setRegistered(params.get('registered') === '1');
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitting(true);
    setError('');

    const result = await signIn('credentials', {
      email,
      password,
      redirect: false,
      callbackUrl,
    });

    setSubmitting(false);

    if (result?.error) {
      setError('邮箱或密码不正确。');
      return;
    }

    router.push(result?.url || callbackUrl);
    router.refresh();
  }

  return (
    <main className="authShell">
      <form className="authPanel" onSubmit={handleSubmit}>
        <div className="authHeader">
          <span className="authBrand">AI 会议</span>
          <h1>登录</h1>
          <p>回到你的多角色思辨工作台。</p>
        </div>

        {registered ? <p className="authSuccess">注册成功，请登录。</p> : null}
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
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>

        <button className="authSubmit" type="submit" disabled={submitting}>
          {submitting ? '登录中...' : '登录'}
        </button>

        <p className="authSwitch">
          还没有账号？<Link href="/register">去注册</Link>
        </p>
      </form>
    </main>
  );
}
