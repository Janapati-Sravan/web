import { useEffect, useState } from 'react';
import { api, setToken } from '../api.js';

const ROLES = [
  { value: 'student', icon: '🎓', label: 'Student', desc: 'Join classes & get attendance' },
  { value: 'teacher', icon: '🧑🏫', label: 'Teacher', desc: 'Host classes & moderate' },
  { value: 'admin', icon: '🛡️', label: 'Administrator', desc: 'Full control & analytics' },
];

export default function Auth({ mode: initialMode = 'login', onSuccess, onBack }) {
  const [mode, setMode] = useState(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('student');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoAccounts, setDemoAccounts] = useState([]);

  useEffect(() => {
    api.demoAccounts().then(d => setDemoAccounts(d.accounts || [])).catch(() => {});
  }, []);

  function switchMode(m) {
    setMode(m);
    setError('');
    setNotice('');
  }

  async function doLogin(em, pw) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.login(em, pw);
      setToken(res.token);
      onSuccess(res.user);
    } catch (e) {
      if (e.data?.pendingApproval) setNotice(e.data.error);
      else setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (mode === 'login') {
      doLogin(email, password);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await api.register({ name, email, password, role });
      if (res.token) {
        setToken(res.token);
        onSuccess(res.user);
      } else {
        setPassword('');
        setMode('login');
        setNotice(res.message || 'Account created. An administrator must approve your access before you can sign in.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-wrap">
      <aside className="auth-side">
        <div className="logo logo-light"><span className="logo-mark">N</span> Next <span className="logo-gen">Gen</span></div>
        <h1 style={{ fontSize: 34, lineHeight: 1.2, margin: '28px 0 12px' }}>
          A safer, smarter classroom for every online lesson.
        </h1>
        <p className="muted" style={{ maxWidth: 440 }}>
          Secure authorised access, AI moderation, face-recognition attendance and live engagement analytics — in one platform.
        </p>
        <ul style={{ listStyle: 'none', padding: 0, margin: '22px 0 0', display: 'grid', gap: 10, fontSize: 14 }}>
          <li>🛡️ Only administrator-approved users can join</li>
          <li>🤖 AI watches speech &amp; chat for abusive language</li>
          <li>🙂 Automatic attendance with face recognition</li>
          <li>📊 Post-session engagement &amp; violation reports</li>
        </ul>
      </aside>

      <main className="auth-main">
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
          <button className="btn btn-ghost btn-sm" onClick={onBack}>← Back to home</button>
        </div>
        <div className="auth-card">
          <h2>{mode === 'login' ? 'Sign in' : 'Create your account'}</h2>
          <p className="muted small" style={{ marginTop: 4 }}>
            {mode === 'login'
              ? 'Use your NextGen account to join your classroom.'
              : 'Student and teacher accounts are activated by an administrator.'}
          </p>

          {error && <div className="alert alert-error" style={{ marginTop: 12 }}>{error}</div>}
          {notice && <div className="alert alert-warn" style={{ marginTop: 12 }}>{notice}</div>}

          <form onSubmit={handleSubmit} style={{ marginTop: 16, display: 'grid', gap: 14 }}>
            {mode === 'register' && (
              <div className="field">
                <label>Full name</label>
                <input value={name} onChange={e => setName(e.target.value)} placeholder="Name" required />
              </div>
            )}
            <div className="field">
              <label>Email address</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="your@mail" required />
            </div>
            <div className="field">
              <label>Password</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" required minLength={6} />
            </div>

            {mode === 'register' && (
              <div className="field">
                <label>I am a…</label>
                <div className="role-picker">
                  {ROLES.map(r => (
                    <button
                      type="button"
                      key={r.value}
                      className={`role-option ${role === r.value ? 'active' : ''}`}
                      onClick={() => setRole(r.value)}
                    >
                      <span style={{ fontSize: 20 }}>{r.icon}</span>
                      <b>{r.label}</b>
                      <span className="muted small">{r.desc}</span>
                    </button>
                  ))}
                </div>
                <p className="hint">After registering, an administrator approves your account before you can sign in.</p>
              </div>
            )}

            <button className="btn btn-primary btn-block" disabled={busy} style={{ padding: '12px 18px' }}>
              {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          {mode === 'login' && demoAccounts.length > 0 && (
            <div className="demo-box">
              <div className="small muted" style={{ fontWeight: 700, marginBottom: 8 }}>Try a demo account — one click sign-in</div>
              <div className="demo-grid">
                {demoAccounts.map(a => (
                  <button key={a.email} className="demo-btn" disabled={busy} onClick={() => doLogin(a.email, a.password)}>
                    <b>{a.label}</b>
                    <span className="muted small">{a.hint}</span>
                    <span className="small">{a.email}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <p className="small muted" style={{ marginTop: 16, textAlign: 'center' }}>
            {mode === 'login' ? (
              <>New to NextGen? <button className="btn btn-ghost btn-sm" onClick={() => switchMode('register')}>Create an account</button></>
            ) : (
              <>Already have an account? <button className="btn btn-ghost btn-sm" onClick={() => switchMode('login')}>Sign in</button></>
            )}
          </p>
        </div>
      </main>
    </div>
  );
}
