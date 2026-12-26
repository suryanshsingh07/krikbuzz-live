import { useCallback, useEffect, useState } from 'react';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { clearAuth, getStoredUser, type AuthUser } from './lib/auth.ts';
import type { SocketStatus } from './lib/socket.ts';
import { Admin } from './pages/Admin.tsx';
import { Landing } from './pages/Landing.tsx';
import { Login } from './pages/Login.tsx';
import { Match } from './pages/Match.tsx';
import { NotFound } from './pages/NotFound.tsx';
import { Signup } from './pages/Signup.tsx';

export default function App() {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting');
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('krikbuzz-theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('krikbuzz-theme', theme);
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
    window.scrollTo({ top: 0 });
  }, []);

  const handleLogout = useCallback(() => {
    clearAuth();
    setUser(null);
    if (path === '/admin') navigate('/');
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
  } else if (path === '/admin') {
    view = <Admin user={user} onNavigate={navigate} />;
  }

  return (
    <div className="app-frame">
      <Header
        user={user}
        socketStatus={showSocketBadge ? socketStatus : undefined}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onNavigate={navigate}
        onLogout={handleLogout}
      />
      <div className="app-main">{view}</div>
      <Footer />
    </div>
  );
}
