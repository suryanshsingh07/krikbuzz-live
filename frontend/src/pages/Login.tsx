import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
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
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotBusy, setForgotBusy] = useState(false);
  const [focusField, setFocusField] = useState<'idle' | 'email' | 'password'>('idle');
  const [demoRole, setDemoRole] = useState('');
  const { showToast } = useToast();

  const demoAccounts: Record<string, { label: string; email: string; password: string }> = {
    fan: {
      label: 'Fan (John)',
      email: 'john@gmail.com',
      password: import.meta.env.VITE_DEMO_FAN_PASSWORD || 'Abcd@1234',
    },
    admin: {
      label: 'Admin (Match Admin)',
      email: String(import.meta.env.VITE_DEMO_ADMIN_EMAIL || 'admin@krikbuzz.live'),
      password: String(import.meta.env.VITE_DEMO_ADMIN_PASSWORD || 'Admin@1234'),
    },
    superadmin: {
      label: 'Superadmin (Super Admin)',
      email: String(import.meta.env.VITE_DEMO_SUPERADMIN_EMAIL || 'superadmin@krikbuzz.live'),
      password: String(import.meta.env.VITE_DEMO_SUPERADMIN_PASSWORD || 'Superadmin@1234'),
    },
  };

  function handleSelectDemo(key: string) {
    setDemoRole(key);
    const acc = demoAccounts[key];
    if (!acc) return;
    setEmail(acc.email);
    setPassword(acc.password);
    showToast(`Filled ${acc.label} credentials.`, 'success', 2200);
  }

  const mascotMsg = forgotMode
    ? 'Drop your email and we will send a one-time reset link!'
    : focusField === 'email'
      ? 'Drop your email to step onto the pitch!'
      : focusField === 'password'
        ? 'Eyes on the ball — enter your password.'
        : email && password
          ? 'Ready to go! Hit Log in!'
          : 'Hey champ! Log in to predict & chat.';
  const mascotMood = busy || forgotBusy ? 'ready' : focusField !== 'idle' ? 'typing' : email && password ? 'ready' : 'idle';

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

  async function handleForgotSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email.trim()) return;
    setForgotBusy(true);
    try {
      const res = await apiPost<{ ok: true; message: string }>(
        '/api/auth/forgot-password',
        { email: email.trim() }
      );
      showToast(res.message, 'success', 5500);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not send reset link.', 'error');
    } finally {
      setForgotBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <button
        type="button"
        className="auth-back-btn"
        onClick={() => {
          if (forgotMode) {
            setForgotMode(false);
          } else if (window.history.length > 1) {
            window.history.back();
          } else {
            onNavigate('/');
          }
        }}
      >
        <ArrowLeft size={16} />
        <span>{forgotMode ? 'Back to Log in' : 'Back'}</span>
      </button>
      <div className="auth-card-wrap">
        <MascotGuide message={mascotMsg} mood={mascotMood} pose="sitting" />
        <div className="auth-card">
          <div className="auth-card-head">
            <h1 className="auth-title">{forgotMode ? 'Forgot password' : 'Log in'}</h1>
            <p className="auth-sub">
              {forgotMode
                ? 'Enter your registered email to receive a one-time reset link valid for 30 minutes.'
                : 'Sign in to predict overs, climb the leaderboard and join fan chat.'}
            </p>
          </div>

          {forgotMode ? (
            <form className="auth-stack" onSubmit={(e) => void handleForgotSubmit(e)}>
              <div className="input-group">
                <label className="form-label" htmlFor="forgot-email">
                  Email address
                </label>
                <input
                  id="forgot-email"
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

              <Button type="submit" variant="primary" className="auth-submit" loading={forgotBusy}>
                Send reset link
              </Button>

              <button
                type="button"
                className="link-btn auth-center-link"
                onClick={() => setForgotMode(false)}
              >
                Back to Log in
              </button>
            </form>
          ) : (
            <form className="auth-stack" onSubmit={(e) => void handleSubmit(e)}>
              <div className="input-group">
                <label className="form-label" htmlFor="demo-creds">
                  Demo credentials (quick fill)
                </label>
                <select
                  id="demo-creds"
                  className="auth-input"
                  value={demoRole}
                  onChange={(e) => handleSelectDemo(e.target.value)}
                >
                  <option value="">Select a demo account...</option>
                  {Object.entries(demoAccounts).map(([key, acc]) => (
                    <option key={key} value={key}>
                      {acc.label}
                    </option>
                  ))}
                </select>
              </div>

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
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <label className="form-label" htmlFor="login-password">
                    Password
                  </label>
                  <button
                    type="button"
                    className="link-btn"
                    style={{ fontSize: '0.78rem' }}
                    onClick={() => setForgotMode(true)}
                  >
                    Forgot password?
                  </button>
                </div>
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
          )}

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
