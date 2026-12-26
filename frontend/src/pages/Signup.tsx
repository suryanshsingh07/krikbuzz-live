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

export function Signup({ onAuth, onNavigate }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [focusField, setFocusField] = useState<'idle' | 'name' | 'email' | 'password'>('idle');
  const { showToast } = useToast();

  const mascotMsg =
    focusField === 'name'
      ? 'What should fans call you in chat?'
      : focusField === 'email'
        ? 'Add your email for your free fan pass!'
        : focusField === 'password'
          ? 'Keep it strong — at least 8 characters!'
          : name && email && password.length >= 8
            ? 'All set! Tap Create account!'
            : 'Welcome aboard! Sign up in 10 seconds.';
  const mascotMood = busy ? 'ready' : focusField !== 'idle' ? 'typing' : 'idle';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await apiPost<{ token: string; user: AuthUser }>('/api/auth/signup', {
        name,
        email,
        password,
      });
      saveAuth(res.token, res.user);
      onAuth(res.user);
      showToast(`Account created. Welcome, ${res.user.name}!`, 'success', 3500);
      onNavigate('/match/demo');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Signup failed. Check your connection.', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <button
        type="button"
        className="auth-back-btn"
        onClick={() => {
          if (window.history.length > 1) {
            window.history.back();
          } else {
            onNavigate('/');
          }
        }}
      >
        <ArrowLeft size={16} />
        <span>Back</span>
      </button>
      <div className="auth-card-wrap">
        <MascotGuide message={mascotMsg} mood={mascotMood} pose="lying" />
        <div className="auth-card">
        <div className="auth-card-head">
          <span className="auth-kicker num">FREE FAN ACCOUNT</span>
          <h1 className="auth-title">Create account</h1>
          <p className="auth-sub">Join in seconds to make over predictions and chat during live matches.</p>
        </div>

        <form className="auth-stack" onSubmit={(e) => void handleSubmit(e)}>
          <div className="input-group">
            <label className="form-label" htmlFor="signup-name">
              Display name
            </label>
            <input
              id="signup-name"
              className="auth-input"
              type="text"
              placeholder="Aarav Sharma"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onFocus={() => setFocusField('name')}
              onBlur={() => setFocusField('idle')}
              autoComplete="name"
            />
          </div>

          <div className="input-group">
            <label className="form-label" htmlFor="signup-email">
              Email address
            </label>
            <input
              id="signup-email"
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
            <label className="form-label" htmlFor="signup-password">
              Password
            </label>
            <div className="password-wrap">
              <input
                id="signup-password"
                className="auth-input password-input"
                type={showPassword ? 'text' : 'password'}
                placeholder="At least 8 characters"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onFocus={() => setFocusField('password')}
                onBlur={() => setFocusField('idle')}
                autoComplete="new-password"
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
            <span className="input-hint">Minimum 8 characters.</span>
          </div>

          <Button type="submit" variant="primary" className="auth-submit" loading={busy}>
            Create account
          </Button>
        </form>

        <div className="auth-footer">
          <span>Already registered?</span>
          <button type="button" className="link-btn" onClick={() => onNavigate('/login')}>
            Log in
          </button>
        </div>
        </div>
      </div>

      <p className="auth-note">
        You can always watch live scores without an account.{' '}
        <button type="button" className="link-btn" onClick={() => onNavigate('/match/demo')}>
          Open live match
        </button>
      </p>
    </main>
  );
}
