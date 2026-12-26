import {
  Bug,
  Home,
  LogOut,
  Moon,
  Radio,
  Shield,
  Sun,
  User,
  X,
} from 'lucide-react';
import type { AuthUser } from '../lib/auth.ts';

interface Props {
  user: AuthUser;
  currentPath: string;
  open: boolean;
  theme: 'light' | 'dark';
  onClose: () => void;
  onNavigate: (path: string) => void;
  onOpenBugReport: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export function Sidebar({
  user,
  currentPath,
  open,
  theme,
  onClose,
  onNavigate,
  onOpenBugReport,
  onToggleTheme,
  onLogout,
}: Props) {
  const isStaff = user.role === 'admin' || user.role === 'superadmin';
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const go = (path: string) => {
    onNavigate(path);
    onClose();
  };

  return (
    <>
      {open && <div className="sidebar-backdrop" onClick={onClose} aria-hidden="true" />}
      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`} aria-label="Account navigation">
        <div className="sidebar-head">
          <div className="sidebar-user">
            <span className="avatar-circle num">{initials || 'KB'}</span>
            <div className="sidebar-user-meta">
              <strong className="sidebar-name">{user.name}</strong>
              <span className={`role-pill role-${user.role}`}>{user.role}</span>
            </div>
          </div>
          <button
            type="button"
            className="toast-close sidebar-close"
            onClick={onClose}
            aria-label="Close menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="sidebar-nav">
          <button
            type="button"
            className={`sidebar-link ${currentPath === '/' ? 'active' : ''}`}
            onClick={() => go('/')}
          >
            <Home size={18} />
            <span>Live Matches</span>
          </button>
          <button
            type="button"
            className={`sidebar-link ${currentPath.startsWith('/match/') ? 'active' : ''}`}
            onClick={() => go('/match/demo')}
          >
            <Radio size={18} />
            <span>Demo Match Room</span>
          </button>
          <button
            type="button"
            className={`sidebar-link ${currentPath === '/profile' ? 'active' : ''}`}
            onClick={() => go('/profile')}
          >
            <User size={18} />
            <span>My Profile</span>
          </button>
          {isStaff && (
            <button
              type="button"
              className={`sidebar-link ${currentPath === '/admin' ? 'active' : ''}`}
              onClick={() => go('/admin')}
            >
              <Shield size={18} />
              <span>Control Room</span>
            </button>
          )}
          <button
            type="button"
            className="sidebar-link"
            onClick={() => {
              onClose();
              onOpenBugReport();
            }}
          >
            <Bug size={18} />
            <span>Report a Bug</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <button type="button" className="sidebar-link" onClick={onToggleTheme}>
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
          <button
            type="button"
            className="sidebar-link sidebar-logout"
            onClick={() => {
              onClose();
              onLogout();
            }}
          >
            <LogOut size={18} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
