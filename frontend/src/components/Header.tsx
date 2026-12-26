import {
  Bug,
  History,
  Home,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Moon,
  Radio,
  Shield,
  Sparkles,
  Sun,
  User,
  Users,
  UserPlus,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { AuthUser } from '../lib/auth.ts';
import type { SocketStatus } from '../lib/socket.ts';
import { Button } from './Button.tsx';
import { ConnectionStatus } from './ConnectionStatus.tsx';

interface Props {
  user: AuthUser | null;
  currentPath: string;
  socketStatus?: SocketStatus;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onOpenBugReport: () => void;
  onOpenFeedback: () => void;
}

export function Header({
  user,
  currentPath,
  socketStatus,
  theme,
  onToggleTheme,
  onNavigate,
  onLogout,
  onOpenBugReport,
  onOpenFeedback,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const isStaff = user && (user.role === 'admin' || user.role === 'superadmin');

  const go = (path: string) => {
    setMenuOpen(false);
    onNavigate(path);
  };

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a
          href="/"
          className="brand-link"
          onClick={(e) => {
            e.preventDefault();
            go('/');
          }}
          aria-label="Krikbuzz Live home"
        >
          <img
            src={theme === 'dark' ? '/favicon-dark.png' : '/favicon.png'}
            alt=""
            className="brand-icon"
          />
          <span className="brand">Krikbuzz Live</span>
        </a>

        {/* Desktop inline navigation (>= 768px) */}
        <nav className="topbar-actions desktop-nav" aria-label="Primary">
          {socketStatus && <ConnectionStatus status={socketStatus} />}
          {user ? (
            <Button size="sm" onClick={() => go('/profile')}>
              {user.name.split(' ')[0]}
            </Button>
          ) : (
            <>
              <Button size="sm" onClick={() => go('/login')}>
                Log in
              </Button>
              <Button size="sm" variant="primary" onClick={() => go('/signup')}>
                Sign up
              </Button>
            </>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={18} strokeWidth={2} /> : <Moon size={18} strokeWidth={2} />}
          </button>
        </nav>

        {/* Mobile / small screen compact actions + 3-line menu (< 768px) */}
        <div className="mobile-header-actions">
          {socketStatus && <ConnectionStatus status={socketStatus} />}
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={18} strokeWidth={2} /> : <Moon size={18} strokeWidth={2} />}
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          >
            {menuOpen ? <X size={20} strokeWidth={2.2} /> : <Menu size={20} strokeWidth={2.2} />}
          </button>
        </div>
      </div>

      {/* Mobile slide-down menu panel */}
      {menuOpen && (
        <>
          <div className="mobile-menu-backdrop" onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <nav className="mobile-menu-panel" aria-label="Mobile navigation">
            <button
              type="button"
              className={`mobile-menu-item ${currentPath === '/' ? 'active' : ''}`}
              onClick={() => go('/')}
            >
              <Home size={18} />
              <span>Live Matches</span>
            </button>
            <button
              type="button"
              className={`mobile-menu-item ${currentPath.startsWith('/match/') ? 'active' : ''}`}
              onClick={() => go('/match/demo')}
            >
              <Radio size={18} />
              <span>Demo Match Room</span>
            </button>
            <button
              type="button"
              className={`mobile-menu-item ${currentPath === '/history' ? 'active' : ''}`}
              onClick={() => go('/history')}
            >
              <History size={18} />
              <span>Previous Matches</span>
            </button>
            <button
              type="button"
              className={`mobile-menu-item ${currentPath === '/ask' ? 'active' : ''}`}
              onClick={() => go('/ask')}
            >
              <Sparkles size={18} />
              <span>Ask AI</span>
            </button>
            <button
              type="button"
              className={`mobile-menu-item ${currentPath.startsWith('/chat') ? 'active' : ''}`}
              onClick={() => go('/chat')}
            >
              <Users size={18} />
              <span>Fan Chat & Groups</span>
            </button>
            <button
              type="button"
              className="mobile-menu-item"
              onClick={() => {
                setMenuOpen(false);
                onOpenFeedback();
              }}
            >
              <MessageSquare size={18} />
              <span>Feedback & Ideas</span>
            </button>

            <div className="mobile-menu-divider" />

            {user ? (
              <>
                <button
                  type="button"
                  className={`mobile-menu-item ${currentPath === '/profile' ? 'active' : ''}`}
                  onClick={() => go('/profile')}
                >
                  <User size={18} />
                  <span>My Profile ({user.name.split(' ')[0]})</span>
                </button>
                {isStaff && (
                  <button
                    type="button"
                    className={`mobile-menu-item ${currentPath === '/admin' ? 'active' : ''}`}
                    onClick={() => go('/admin')}
                  >
                    <Shield size={18} />
                    <span>Control Room</span>
                  </button>
                )}
                <button
                  type="button"
                  className="mobile-menu-item"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenBugReport();
                  }}
                >
                  <Bug size={18} />
                  <span>Report a Bug</span>
                </button>
                <button
                  type="button"
                  className="mobile-menu-item mobile-menu-danger"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout();
                  }}
                >
                  <LogOut size={18} />
                  <span>Log out</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`mobile-menu-item ${currentPath === '/login' ? 'active' : ''}`}
                  onClick={() => go('/login')}
                >
                  <LogIn size={18} />
                  <span>Log in</span>
                </button>
                <button
                  type="button"
                  className="mobile-menu-item mobile-menu-primary"
                  onClick={() => go('/signup')}
                >
                  <UserPlus size={18} />
                  <span>Sign up</span>
                </button>
              </>
            )}
          </nav>
        </>
      )}
    </header>
  );
}
