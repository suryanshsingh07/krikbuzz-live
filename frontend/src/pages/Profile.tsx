import { Bug, Eye, EyeOff, KeyRound, LogOut, Radio, Shield } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../components/Button.tsx';
import { ErrorState } from '../components/ErrorState.tsx';
import { useToast } from '../components/Toast.tsx';
import { ApiError, apiPatch, apiPost } from '../lib/api.ts';
import { getStoredToken, saveAuth, type AuthUser } from '../lib/auth.ts';

interface Props {
  user: AuthUser | null;
  onUserUpdated: (user: AuthUser) => void;
  onNavigate: (path: string) => void;
  onOpenBugReport: () => void;
  onLogout: () => void;
}

export function Profile({ user, onUserUpdated, onNavigate, onOpenBugReport, onLogout }: Props) {
  const [name, setName] = useState(user?.name ?? '');
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [pwBusy, setPwBusy] = useState(false);

  const { showToast } = useToast();

  if (!user) {
    return (
      <main className="page">
        <ErrorState
          title="Sign in to view your profile"
          message="Your profile, predictions, and bug reports are linked to your Krikbuzz account."
          onRetry={() => onNavigate('/login')}
        />
      </main>
    );
  }

  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const isStaff = user.role === 'admin' || user.role === 'superadmin';

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const res = await apiPatch<{ user: AuthUser }>('/api/auth/profile', { name: name.trim() });
      const token = getStoredToken();
      if (token) saveAuth(token, res.user);
      onUserUpdated(res.user);
      showToast('Profile updated.', 'success', 3000);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update profile.', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      showToast('New password must be at least 8 characters.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }
    setPwBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; message: string }>('/api/auth/change-password', {
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPwOpen(false);
      showToast(res.message || 'Password updated successfully.', 'success', 4000);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not change password.', 'error');
    } finally {
      setPwBusy(false);
    }
  }

  return (
    <main className="page profile-page">
      <div className="profile-header">
        <span className="avatar-circle avatar-lg num">{initials || 'KB'}</span>
        <div>
          <h1 className="auth-title" style={{ marginBottom: 4 }}>
            {user.name}
          </h1>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <span className="panel-note" style={{ margin: 0 }}>{user.email}</span>
            <span className={`role-pill role-${user.role}`}>{user.role}</span>
          </div>
        </div>
      </div>

      <section className="profile-card" aria-label="Account details">
        <h2 className="section-title">Account Settings</h2>
        <form className="auth-stack" onSubmit={(e) => void handleSave(e)}>
          <div className="input-group">
            <label className="form-label" htmlFor="profile-name">
              Display name
            </label>
            <input
              id="profile-name"
              className="auth-input"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="input-group">
            <label className="form-label" htmlFor="profile-email">
              Email (read-only)
            </label>
            <input id="profile-email" className="auth-input" type="email" value={user.email} disabled />
          </div>
          <div>
            <Button type="submit" variant="primary" loading={saving}>
              Save changes
            </Button>
          </div>
        </form>
      </section>

      <section className="profile-card" aria-label="Change password">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h2 className="section-title" style={{ display: 'flex', alignItems: 'center', gap: 8, margin: 0, borderBottom: 'none', paddingBottom: 0 }}>
            <KeyRound size={17} /> Security
          </h2>
          {!pwOpen && (
            <Button size="sm" onClick={() => setPwOpen(true)}>
              Change Password
            </Button>
          )}
        </div>

        {pwOpen && (
          <form className="auth-stack" style={{ marginTop: 12 }} onSubmit={(e) => void handleChangePassword(e)}>
            <div className="input-group">
              <label className="form-label" htmlFor="cp-current">
                Current password
              </label>
              <div className="password-wrap">
                <input
                  id="cp-current"
                  className="auth-input password-input"
                  type={showPw ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  autoComplete="current-password"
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
              <label className="form-label" htmlFor="cp-new">
                New password (8+ characters)
              </label>
              <input
                id="cp-new"
                className="auth-input"
                type={showPw ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>

            <div className="input-group">
              <label className="form-label" htmlFor="cp-confirm">
                Confirm new password
              </label>
              <input
                id="cp-confirm"
                className="auth-input"
                type={showPw ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <Button type="submit" variant="primary" loading={pwBusy}>
                Update password
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setPwOpen(false);
                  setCurrentPassword('');
                  setNewPassword('');
                  setConfirmPassword('');
                }}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </section>

      <section className="profile-card" aria-label="Quick actions">
        <h2 className="section-title">Quick Actions</h2>
        <div className="notfound-actions" style={{ marginTop: 0 }}>
          <Button variant="primary" onClick={() => onNavigate('/match/demo')}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Radio size={16} /> Open demo room
            </span>
          </Button>
          <Button onClick={onOpenBugReport}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Bug size={16} /> Report a bug
            </span>
          </Button>
          <Button variant="danger" onClick={onLogout}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <LogOut size={16} /> Log out
            </span>
          </Button>
          {isStaff && (
            <Button onClick={() => onNavigate('/admin')}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Shield size={16} /> Control Room
              </span>
            </Button>
          )}
        </div>
      </section>
    </main>
  );
}
