import { Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../components/Button.tsx';
import { MascotGuide } from '../components/MascotGuide.tsx';
import { useToast } from '../components/Toast.tsx';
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
  const [focusField, setFocusField] = useState<'idle' | 'email' | 'password'>('idle');
  const { showToast } = useToast();

  const mascotMsg =
    focusField === 'email'
      ? 'Drop your email to step onto the pitch!'
      : focusField === 'password'
        ? 'Eyes on the ball — enter your password.'
        : email && password
          ? 'Ready to go! Hit Log in!'
          : 'Hey champ! Log in to predict & chat.';
  const mascotMood = busy ? 'ready' : focusField !== 'idle' ? 'typing' : email && password ? 'ready' : 'idle';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiPost<{ token: string; user: AuthUser }>('/api/auth/login', {
        email,
        password,
      });
      saveAuth(res.token, res.user);
      onAuth(res.user);
      showToast(`Welcome back, ${res.user.name}.`, 'success', 3000);
      onNavigate(res.user.role === 'admin' || res.user.role === 'superadmin' ? '/admin' : '/match/demo');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Login failed. Check your connection.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card-wrap">
        <MascotGuide message={mascotMsg} mood={mascotMood} pose="sitting" />
        <div className="auth-card">
        <div className="auth-card-head">
          <span className="auth-kicker num">MATCH CENTRE ACCOUNT</span>
          <h1 className="auth-title">Log in</h1>
          <p className="auth-sub">Sign in to predict overs, climb the leaderboard, and join fan chat.</p>
        </div>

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
              onFocus={() => setFocusField('email')}
              onBlur={() => setFocusField('idle')}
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
                onFocus={() => setFocusField('password')}
                onBlur={() => setFocusField('idle')}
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
