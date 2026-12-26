import { ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../components/Button.tsx';
import { useToast } from '../components/Toast.tsx';
import { ApiError, apiPost } from '../lib/api.ts';

interface Props {
  onNavigate: (path: string) => void;
}

export function ResetPassword({ onNavigate }: Props) {
  const params = new URLSearchParams(window.location.search);
  const email = params.get('email') ?? '';
  const token = params.get('token') ?? '';

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const { showToast } = useToast();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!email || !token) {
      showToast('Invalid password reset link.', 'error');
      return;
    }
    if (newPassword.length < 8) {
      showToast('New password must be at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('Passwords do not match.', 'error');
      return;
    }

    setBusy(true);
    try {
      const res = await apiPost<{ ok: true; message: string }>('/api/auth/reset-password', {
        email,
        token,
        newPassword,
      });
      setDone(true);
      showToast(res.message, 'success', 4500);
    } catch (err) {
      showToast(
        err instanceof ApiError ? err.message : 'This reset link is invalid, expired, or already used.',
        'error'
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <button
        type="button"
        className="auth-back-btn"
        onClick={() => onNavigate('/login')}
      >
        <ArrowLeft size={16} />
        <span>Back to Log in</span>
      </button>
      <div className="auth-card-wrap">
        <div className="auth-card">
          <div className="auth-card-head">
            <span className="auth-kicker num">ONE-TIME PASSWORD RESET</span>
            <h1 className="auth-title">Set new password</h1>
            <p className="auth-sub">
              {email
                ? `Resetting password for ${email}. This link works once.`
                : 'Reset link is missing required details.'}
            </p>
          </div>

          {done ? (
            <div className="auth-stack">
              <p className="locked-note">
                Your password has been updated and this one-time link is now deactivated.
              </p>
              <Button variant="primary" onClick={() => onNavigate('/login')}>
                Go to Log in
              </Button>
            </div>
          ) : !email || !token ? (
            <div className="auth-stack">
              <p className="msg-err">Invalid or incomplete reset link.</p>
              <Button variant="primary" onClick={() => onNavigate('/login')}>
                Back to Log in
              </Button>
            </div>
          ) : (
            <form className="auth-stack" onSubmit={(e) => void handleSubmit(e)}>
              <div className="input-group">
                <label className="form-label" htmlFor="rp-new">
                  New password (8+ characters)
                </label>
                <div className="password-wrap">
                  <input
                    id="rp-new"
                    className="auth-input password-input"
                    type={showPw ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button
                    type="button"
                    className="pw-toggle"
                    onClick={() => setShowPw((v) => !v)}
                    aria-label={showPw ? 'Hide passwords' : 'Show passwords'}
                  >
                    {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="input-group">
                <label className="form-label" htmlFor="rp-confirm">
                  Confirm new password
                </label>
                <input
                  id="rp-confirm"
                  className="auth-input"
                  type={showPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                />
              </div>

              <Button type="submit" variant="primary" className="auth-submit" loading={busy}>
                Reset password
              </Button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
