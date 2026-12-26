import { Bug } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { BugReportModal } from './components/BugReportModal.tsx';
import { FeedbackModal } from './components/FeedbackModal.tsx';
import { Footer } from './components/Footer.tsx';
import { Header } from './components/Header.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import { clearAuth, getStoredUser, type AuthUser } from './lib/auth.ts';
import type { SocketStatus } from './lib/socket.ts';
import { Admin } from './pages/Admin.tsx';
import { AskPage } from './pages/AskPage.tsx';
import { CommunityChat } from './pages/CommunityChat.tsx';
import { History } from './pages/History.tsx';
import { Landing } from './pages/Landing.tsx';
import { Login } from './pages/Login.tsx';
import { Match } from './pages/Match.tsx';
import { NotFound } from './pages/NotFound.tsx';
import { Profile } from './pages/Profile.tsx';
import { ResetPassword } from './pages/ResetPassword.tsx';
import { Signup } from './pages/Signup.tsx';

export default function App() {
  const [path, setPath] = useState<string>(() => window.location.pathname || '/');
  const [user, setUser] = useState<AuthUser | null>(() => getStoredUser());
  const [socketStatus, setSocketStatus] = useState<SocketStatus>('connecting');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => localStorage.getItem('krikbuzz-sidebar-collapsed') === '1'
  );
  const [bugModalOpen, setBugModalOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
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
    localStorage.setItem('krikbuzz-sidebar-collapsed', sidebarCollapsed ? '1' : '0');
  }, [sidebarCollapsed]);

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
  } else if (path === '/history') {
    view = <History onNavigate={navigate} />;
  } else if (path === '/ask') {
    view = <AskPage />;
  } else if (path.startsWith('/chat')) {
    view = <CommunityChat user={user} onNavigate={navigate} />;
  } else if (path === '/login') {
    view = <Login onAuth={setUser} onNavigate={navigate} />;
  } else if (path.startsWith('/reset-password')) {
    view = <ResetPassword onNavigate={navigate} />;
  } else if (path === '/signup') {
    view = <Signup onAuth={setUser} onNavigate={navigate} />;
  } else if (path === '/profile') {
    view = (
      <Profile
        user={user}
        onUserUpdated={setUser}
        onNavigate={navigate}
        onOpenBugReport={() => setBugModalOpen(true)}
        onLogout={handleLogout}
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
          collapsed={sidebarCollapsed}
          theme={theme}
          onClose={() => setSidebarOpen(false)}
          onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
          onNavigate={navigate}
          onOpenFeedback={() => setFeedbackOpen(true)}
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
          onOpenFeedback={() => setFeedbackOpen(true)}
        />
        <div className="app-main">{view}</div>
        <Footer theme={theme} />
      </div>

      <button
        type="button"
        className="bug-fab"
        onClick={() => setBugModalOpen(true)}
        aria-label="Report a bug"
        title="Report a bug"
      >
        <Bug size={20} strokeWidth={2.2} />
      </button>

      <BugReportModal open={bugModalOpen} onClose={() => setBugModalOpen(false)} />
      <FeedbackModal open={feedbackOpen} onClose={() => setFeedbackOpen(false)} />
    </div>
  );
}
