import { useCallback, useEffect, useState } from 'react';
import { BugReportModal } from './components/BugReportModal.tsx';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { clearAuth, getStoredUser, type AuthUser } from './lib/auth.ts';
import type { SocketStatus } from './lib/socket.ts';
import { Admin } from './pages/Admin.tsx';
import { Landing } from './pages/Landing.tsx';
import { Login } from './pages/Login.tsx';
import { Match } from './pages/Match.tsx';
import { NotFound } from './pages/NotFound.tsx';
import { Profile } from './pages/Profile.tsx';
import { Signup } from './pages/Signup.tsx';

export default function App() {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [bugModalOpen, setBugModalOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('krikbuzz-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('krikbuzz-theme', theme);
    const favicon = document.getElementById('app-favicon') as HTMLLinkElement | null;
    if (favicon) {
      favicon.href = theme === 'dark' ? '/favicon-dark.png' : '/favicon.png';
    }
  }, [theme]);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (nextPath !== window.location.pathname) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath);
    setSidebarOpen(false);
    window.scrollTo({ top: 0 });
  }, []);

  const handleLogout = useCallback(() => {
    clearAuth();
    setUser(null);
    setSidebarOpen(false);
    if (path === '/admin' || path === '/profile') navigate('/');
  }, [navigate, path]);

  const showSocketBadge = path === '/' || path.startsWith('/match/');
  const matchRoute = path.match(/^\/match\/([^/]+)\/?$/);

  let view = <NotFound onNavigate={navigate} />;
  if (path === '/') {
    view = <Landing onNavigate={navigate} onSocketStatus={setSocketStatus} />;
  } else if (matchRoute) {
    view = (
      <Match
        matchId={decodeURIComponent(matchRoute[1]!)}
        user={user}
        socketStatus={socketStatus}
        onSocketStatus={setSocketStatus}
        onNavigate={navigate}
      />
    );
  } else if (path === '/login') {
    view = <Login onAuth={setUser} onNavigate={navigate} />;
  } else if (path === '/signup') {
    view = <Signup onAuth={setUser} onNavigate={navigate} />;
  } else if (path === '/profile') {
    view = (
      <Profile
        user={user}
        onUserUpdated={setUser}
        onNavigate={navigate}
        onOpenBugReport={() => setBugModalOpen(true)}
      />
    );
  } else if (path === '/admin') {
    view = <Admin user={user} onNavigate={navigate} />;
  }

  return (
    <div className={`app-frame ${user ? 'has-sidebar' : ''}`}>
      {user && (
        <Sidebar
          user={user}
          currentPath={path}
          open={sidebarOpen}
          theme={theme}
          onClose={() => setSidebarOpen(false)}
          onNavigate={navigate}
          onOpenBugReport={() => setBugModalOpen(true)}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onLogout={handleLogout}
        />
      )}
      <div className="app-content">
        <Header
          user={user}
          currentPath={path}
          socketStatus={showSocketBadge ? socketStatus : undefined}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          onNavigate={navigate}
          onLogout={handleLogout}
          onOpenBugReport={() => setBugModalOpen(true)}
        />
        <div className="app-main">{view}</div>
        <Footer theme={theme} />
      </div>
      <BugReportModal open={bugModalOpen} onClose={() => setBugModalOpen(false)} />
    </div>
  );
}
