import { useState, type FormEvent } from 'react';
import { Button } from '../components/Button.tsx';
import { ApiError, apiPost } from '../lib/api.ts';
import { saveAuth, type AuthUser } from '../lib/auth.ts';

interface Props {
  onAuth: (user: AuthUser) => void;
  onNavigate: (path: string) => void;
}

export function Signup({ onAuth, onNavigate }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await apiPost<{ token: string; user: AuthUser }>('/api/auth/signup', {
        name,
        email,
        password,
      });
      saveAuth(res.token, res.user);
      onAuth(res.user);
      onNavigate('/match/demo');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Signup failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page auth-page">
      <h1 className="section-title">Sign up</h1>
      <p className="panel-note">Create a free fan account. You can always watch the score without logging in.</p>

      <form className="stack-form" onSubmit={(e) => void handleSubmit(e)}>
        <label className="form-label">
          Name
          <input
            className="field"
            type="text"
            required
            maxLength={80}
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
          />
        </label>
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
          Password (8+ chars)
          <input
            className="field"
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="new-password"
          />
        </label>
        <Button type="submit" variant="primary" loading={busy}>
          Create account
        </Button>
      </form>

      {error && (
        <p className="msg-err" role="alert">
          {error}
        </p>
      )}

      <p className="panel-note" style={{ marginTop: 16 }}>
        Already registered?{' '}
        <button type="button" className="link-btn" onClick={() => onNavigate('/login')}>
          Log in
        </button>
      </p>
    </main>
  );
}
