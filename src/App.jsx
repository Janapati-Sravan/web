import { useCallback, useEffect, useState } from 'react';
import { api, getToken, setToken } from './api.js';
import { Avatar, EmptyNote, RoleBadge, SessionBadge, Spinner } from './components/Bits.jsx';
import Landing from './views/Landing.jsx';
import Auth from './views/Auth.jsx';
import Dashboard from './views/Dashboard.jsx';
import Classroom from './views/Classroom.jsx';
import Analytics from './views/Analytics.jsx';

export default function App() {
  const [user, setUser] = useState(null);
  const [view, setView] = useState('landing'); // landing | auth-login | auth-register | app
  const [tab, setTab] = useState('dashboard'); // dashboard | classroom | analytics
  const [selectedSession, setSelectedSession] = useState(null);
  const [checking, setChecking] = useState(true);
  const [toasts, setToasts] = useState([]);
  const [sessionList, setSessionList] = useState([]);

  const notify = useCallback((msg, type = 'success') => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev, { id, msg, type }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 5000);
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setChecking(false);
      return;
    }
    api.me()
      .then(d => {
        setUser(d.user);
        setView('app');
      })
      .catch(() => {
        setToken(null);
        setView('landing');
      })
      .finally(() => setChecking(false));
  }, []);

  useEffect(() => {
    if (view === 'app' && tab === 'analytics' && !selectedSession) {
      api.sessions().then(d => setSessionList(d.sessions || [])).catch(() => {});
    }
  }, [view, tab, selectedSession]);

  function handleAuthSuccess(u) {
    setUser(u);
    setView('app');
    setTab('dashboard');
    setSelectedSession(null);
    notify(`👋 Welcome, ${u.name.split(' ')[0]}!`);
  }

  function logout() {
    setToken(null);
    setUser(null);
    setView('landing');
    setTab('dashboard');
    setSelectedSession(null);
  }

  function openSession(s) {
    setSelectedSession(s);
    setTab('classroom');
  }

  function openAnalytics(s) {
    setSelectedSession(s);
    setTab('analytics');
  }

  if (checking) return <Spinner text="Starting NextGen…" />;

  const toastStack = (
    <div className="toast-stack">
      {toasts.map(t => (
        <div key={t.id} className={`toast ${t.type === 'danger' ? 'danger' : t.type === 'warn' ? 'warn' : 'success'}`}>
          {t.msg}
        </div>
      ))}
    </div>
  );

  if (view === 'landing') {
    return (
      <>
        {toastStack}
        <Landing
          onLogin={() => setView('auth-login')}
          onRegister={() => setView('auth-register')}
        />
      </>
    );
  }

  if (view === 'auth-login' || view === 'auth-register') {
    return (
      <>
        {toastStack}
        <Auth
          mode={view === 'auth-register' ? 'register' : 'login'}
          onSuccess={handleAuthSuccess}
          onBack={() => setView('landing')}
        />
      </>
    );
  }

  const isStaff = user && (user.role === 'admin' || user.role === 'teacher');

  return (
    <div className="shell">
      {toastStack}
      <header className="topbar">
        <button className="logo" style={{ background: 'none', border: 0, cursor: 'pointer' }} onClick={() => { setTab('dashboard'); setSelectedSession(null); }}>
          <span className="logo-mark">N</span> Next <span className="logo-gen">Gen</span>
        </button>
        <nav className="topbar-nav">
          <button className={tab === 'dashboard' ? 'active' : ''} onClick={() => { setTab('dashboard'); setSelectedSession(null); }}>Dashboard</button>
          {tab === 'classroom' && selectedSession && (
            <button className="active" onClick={() => setTab('classroom')}>🔴 {selectedSession.code}</button>
          )}
          {isStaff && (
            <button className={tab === 'analytics' ? 'active' : ''} onClick={() => setTab('analytics')}>📊 Analytics</button>
          )}
        </nav>
        <div className="row" style={{ gap: 10, marginLeft: 'auto', alignItems: 'center' }}>
          <Avatar user={user} />
          <span className="small" style={{ lineHeight: 1.2 }}>
            <b style={{ display: 'block' }}>{user.name}</b>
            <RoleBadge role={user.role} />
          </span>
          <button className="btn btn-ghost btn-sm" onClick={logout}>Sign out</button>
        </div>
      </header>

      <main className="page">
        {tab === 'dashboard' && (
          <Dashboard user={user} onOpenSession={openSession} onOpenAnalytics={openAnalytics} notify={notify} />
        )}

        {tab === 'classroom' && selectedSession && (
          <Classroom
            user={user}
            session={selectedSession}
            onBack={() => { setTab('dashboard'); setSelectedSession(null); }}
            notify={notify}
          />
        )}

        {tab === 'analytics' && isStaff && (
          selectedSession ? (
            <Analytics
              session={selectedSession}
              user={user}
              onBack={() => { setTab('dashboard'); setSelectedSession(null); }}
              notify={notify}
            />
          ) : (
            <div>
              <div className="page-head">
                <div>
                  <h1>Analytics &amp; reports</h1>
                  <p className="muted">Pick a session to view participation, engagement, violations and generate a post-session report.</p>
                </div>
              </div>
              {sessionList.length === 0 ? (
                <EmptyNote text="No sessions found." />
              ) : (
                <div className="session-grid">
                  {sessionList.map(s => (
                    <div className="session-card" key={s.id}>
                      <div className="spread">
                        <span className="badge badge-scheduled">{s.code}</span>
                        <SessionBadge status={s.status} />
                      </div>
                      <h3 style={{ margin: '10px 0 4px' }}>{s.title}</h3>
                      <p className="muted small">{s.subject} · {s.date} {s.startTime}</p>
                      <button className="btn btn-primary btn-sm" onClick={() => openAnalytics(s)}>View analytics</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )
        )}
      </main>
    </div>
  );
}
