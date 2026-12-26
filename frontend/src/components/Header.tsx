import { Moon, Sun } from 'lucide-react';
import type { AuthUser } from '../lib/auth.ts';
import type { SocketStatus } from '../lib/socket.ts';
import { Button } from './Button.tsx';
import { ConnectionStatus } from './ConnectionStatus.tsx';

interface Props {
  user: AuthUser | null;
  socketStatus?: SocketStatus;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}

export function Header({
  user,
  socketStatus,
  theme,
  onToggleTheme,
  onNavigate,
  onLogout,
}: Props) {
  const isStaff = user && (user.role === 'admin' || user.role === 'superadmin');

  return (
    <header className="topbar">
      <div className="topbar-inner">
        <a
          href="/"
          className="brand-link"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('/');
          }}
        >
          <span className="brand-mark" aria-hidden="true" />
          <span className="brand">Krikbuzz Live</span>
        </a>

        <nav className="topbar-actions" aria-label="Primary">
          {socketStatus && <ConnectionStatus status={socketStatus} />}
          {isStaff && (
            <Button size="sm" onClick={() => onNavigate('/admin')}>
              Admin
            </Button>
          )}
          {user ? (
            <Button size="sm" onClick={onLogout}>
              Sign out
            </Button>
          ) : (
            <>
              <Button size="sm" onClick={() => onNavigate('/login')}>
                Log in
              </Button>
              <Button size="sm" variant="primary" onClick={() => onNavigate('/signup')}>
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
      </div>
    </header>
  );
}
