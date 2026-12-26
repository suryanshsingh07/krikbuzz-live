import { useState, type FormEvent } from 'react';
import { Button } from '../components/Button.tsx';
import { ApiError, apiPost } from '../lib/api.ts';
import { saveAuth, type AuthUser } from '../lib/auth.ts';

interface Props {
  onAuth: (user: AuthUser) => void;
  onNavigate: (path: string) => void;
}

export function Login({ onAuth, onNavigate }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiPost<{ token: string; user: AuthUser }>('/api/auth/login', {
        email,
        password,
      });
      saveAuth(res.token, res.user);
      onAuth(res.user);
      onNavigate(res.user.role === 'admin' || res.user.role === 'superadmin' ? '/admin' : '/match/demo');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page auth-page">
      <h1 className="section-title">Log in</h1>
      <p className="panel-note">Sign in to predict overs and join match chat.</p>

      <form className="stack-form" onSubmit={(e) => void handleSubmit(e)}>
        <label className="form-label">
          Email
          <input
            className="field"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />
        </label>
        <label className="form-label">
          Password
          <input
            className="field"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        <Button type="submit" variant="primary" loading={busy}>
          Log in
        </Button>
      </form>

      {error && (
        <p className="msg-err" role="alert">
          {error}
        </p>
      )}

      <p className="panel-note" style={{ marginTop: 16 }}>
        New here?{' '}
        <button type="button" className="link-btn" onClick={() => onNavigate('/signup')}>
          Create an account
        </button>
      </p>
    </main>
  );
}
