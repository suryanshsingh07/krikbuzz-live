import {
  ChevronLeft,
  ChevronRight,
  History,
  Home,
  LogOut,
  MessageSquare,
  Moon,
  Radio,
  Shield,
  Sparkles,
  Sun,
  User,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser } from '../lib/auth.ts';

interface Props {
  user: AuthUser;
  currentPath: string;
  open: boolean;
  collapsed: boolean;
  theme: 'light' | 'dark';
  onClose: () => void;
  onToggleCollapse: () => void;
  onNavigate: (path: string) => void;
  onOpenFeedback: () => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export function Sidebar({
  user,
  currentPath,
  open,
  collapsed,
  theme,
  onClose,
  onToggleCollapse,
  onNavigate,
  onOpenFeedback,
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
      <aside
        className={`sidebar ${open ? 'sidebar-open' : ''} ${collapsed ? 'sidebar-collapsed' : ''}`}
        aria-label="Account navigation"
      >
        <div className="sidebar-head">
          <div className="sidebar-user">
            <span className="avatar-circle num" title={user.name}>
              {initials || 'KB'}
            </span>
            <div className="sidebar-user-meta">
              <strong className="sidebar-name">{user.name}</strong>
              <span className={`role-pill role-${user.role}`}>{user.role}</span>
            </div>
          </div>
          <button
            type="button"
            className="toast-close sidebar-collapse-btn"
            onClick={onToggleCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Minimize sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Minimize sidebar'}
          >
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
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
            title="Live Matches"
            className={`sidebar-link ${currentPath === '/' ? 'active' : ''}`}
            onClick={() => go('/')}
          >
            <Home size={18} />
            <span>Live Matches</span>
          </button>
          <button
            type="button"
            title="Demo Match Room"
            className={`sidebar-link ${currentPath.startsWith('/match/') ? 'active' : ''}`}
            onClick={() => go('/match/demo')}
          >
            <Radio size={18} />
            <span>Demo Match Room</span>
          </button>
          <button
            type="button"
            title="Previous Matches"
            className={`sidebar-link ${currentPath === '/history' ? 'active' : ''}`}
            onClick={() => go('/history')}
          >
            <History size={18} />
            <span>Previous Matches</span>
          </button>
          <button
            type="button"
            title="Ask AI"
            className={`sidebar-link ${currentPath === '/ask' ? 'active' : ''}`}
            onClick={() => go('/ask')}
          >
            <Sparkles size={18} />
            <span>Ask AI</span>
          </button>
          <button
            type="button"
            title="Global & Group Chat"
            className={`sidebar-link ${currentPath.startsWith('/chat') ? 'active' : ''}`}
            onClick={() => go('/chat')}
          >
            <Users size={18} />
            <span>Fan Chat & Groups</span>
          </button>
          <button
            type="button"
            title="My Profile"
            className={`sidebar-link ${currentPath === '/profile' ? 'active' : ''}`}
            onClick={() => go('/profile')}
          >
            <User size={18} />
            <span>My Profile</span>
          </button>
          {isStaff && (
            <button
              type="button"
              title="Control Room"
              className={`sidebar-link ${currentPath === '/admin' ? 'active' : ''}`}
              onClick={() => go('/admin')}
            >
              <Shield size={18} />
              <span>Control Room</span>
            </button>
          )}
          <button
            type="button"
            title="Feedback & Suggestions"
            className="sidebar-link"
            onClick={() => {
              onClose();
              onOpenFeedback();
            }}
          >
            <MessageSquare size={18} />
            <span>Feedback & Ideas</span>
          </button>
        </nav>

        <div className="sidebar-footer">
          <button
            type="button"
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
            className="sidebar-link"
            onClick={onToggleTheme}
          >
            {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            <span>{theme === 'dark' ? 'Light theme' : 'Dark theme'}</span>
          </button>
          <button
            type="button"
            title="Sign out"
            className="sidebar-link sidebar-logout"
            onClick={() => {
              onClose();
              onLogout();
            }}
          >
            <LogOut size={18} />
            <span>Log out</span>
          </button>
        </div>
      </aside>
    </>
  );
}
