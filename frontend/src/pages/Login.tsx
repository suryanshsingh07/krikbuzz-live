import { Eye, EyeOff } from 'lucide-react';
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
  const [showPassword, setShowPassword] = useState(false);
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
      setError(err instanceof ApiError ? err.message : 'Login failed. Check your connection.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <div className="auth-card-head">
          <span className="auth-kicker num">MATCH CENTRE ACCOUNT</span>
          <h1 className="auth-title">Log in</h1>
          <p className="auth-sub">Sign in to predict overs, climb the leaderboard, and join fan chat.</p>
        </div>

        {error && (
          <div className="auth-alert" role="alert">
            {error}
          </div>
        )}

        <form className="auth-stack" onSubmit={(e) => void handleSubmit(e)}>
          <div className="input-group">
            <label className="form-label" htmlFor="login-email">
              Email address
            </label>
            <input
              id="login-email"
              className="auth-input"
              type="email"
              placeholder="fan@example.com"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>

          <div className="input-group">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <div className="password-wrap">
              <input
                id="login-password"
                className="auth-input password-input"
                type={showPassword ? 'text' : 'password'}
                placeholder="Enter your password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
              />
              <button
                type="button"
                className="pw-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <Button type="submit" variant="primary" className="auth-submit" loading={busy}>
            Log in
          </Button>
        </form>

        <div className="auth-footer">
          <span>New to Krikbuzz Live?</span>
          <button type="button" className="link-btn" onClick={() => onNavigate('/signup')}>
            Create an account
          </button>
        </div>
      </div>

      <p className="auth-note">
        Just want the score?{' '}
        <button type="button" className="link-btn" onClick={() => onNavigate('/match/demo')}>
          Watch live without signing in
        </button>
      </p>
    </main>
  );
}
