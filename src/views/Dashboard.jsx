import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Avatar, EmptyNote, Modal, RiskBadge, RoleBadge, SessionBadge, Spinner, TimeAgo } from '../components/Bits.jsx';

const today = new Date().toISOString().slice(0, 10);

export default function Dashboard({ user, onOpenSession, onOpenAnalytics, notify }) {
  const isStaff = user.role === 'admin' || user.role === 'teacher';
  const isAdmin = user.role === 'admin';
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [pending, setPending] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [students, setStudents] = useState([]);
  const [form, setForm] = useState({ title: '', subject: 'Artificial Intelligence', date: today, startTime: '10:00', durationMin: 60 });
  const [roster, setRoster] = useState([]);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.dashboard();
      setData(d);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPending = useCallback(() => {
    if (!isAdmin) return;
    api.pendingUsers().then(d => setPending(d.users || [])).catch(() => {});
  }, [isAdmin]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadPending(); }, [loadPending]);
  useEffect(() => {
    if (isStaff) api.users('?role=student').then(d => setStudents(d.users || [])).catch(() => {});
  }, [isStaff]);

  async function handleStart(s) {
    try {
      await api.startSession(s.id);
      notify('🔴 Session is now LIVE.');
      load();
    } catch (e) { notify(e.message, 'danger'); }
  }

  async function handleEnd(s) {
    try {
      await api.endSession(s.id);
      notify('Session ended. Analytics are ready.');
      load();
    } catch (e) { notify(e.message, 'danger'); }
  }

  async function handleApprove(u) {
    try {
      const r = await api.approveUser(u.id);
      notify(r.message || `${u.name} approved.`);
      loadPending();
      load();
    } catch (e) { notify(e.message, 'danger'); }
  }

  async function handleViolation(v, action) {
    try {
      await api.violationAction(v.id, action);
      notify(`Violation ${action === 'dismiss' ? 'dismissed' : 'actioned'} (${action}).`);
      load();
    } catch (e) { notify(e.message, 'danger'); }
  }

  function toggleRosterId(id) {
    setRoster(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  async function handleCreate(e) {
    e.preventDefault();
    setCreating(true);
    try {
      await api.createSession({ ...form, durationMin: Number(form.durationMin), roster });
      notify('📅 Session scheduled.');
      setShowCreate(false);
      setForm({ title: '', subject: 'Artificial Intelligence', date: today, startTime: '10:00', durationMin: 60 });
      setRoster([]);
      load();
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setCreating(false);
    }
  }

  if (loading) return <Spinner text="Loading your dashboard…" />;
  if (error && !data) {
    return (
      <div>
        <div className="alert alert-error">{error}</div>
        <button className="btn btn-primary" onClick={load}>Retry</button>
      </div>
    );
  }

  const stats = data?.stats || {};
  const sessions = data?.sessions || [];
  const violations = data?.recentViolations || [];
  const attendance = data?.recentAttendance || [];
  const audits = data?.audits || [];

  const cards = [
    { label: 'Sessions today', value: stats.sessionsToday ?? '—' },
    { label: 'Live now', value: stats.liveNow ?? 0 },
    ...(isStaff ? [{ label: 'Total users', value: stats.totalUsers ?? '—' }] : []),
    ...(isStaff ? [{ label: 'Students', value: stats.students ?? '—' }] : []),
    { label: 'Attendance records', value: stats.attendanceRecords ?? 0 },
    { label: 'Open violations', value: stats.openViolations ?? 0, danger: (stats.openViolations || 0) > 0 },
    ...(isAdmin ? [{ label: 'Pending approvals', value: stats.pendingApprovals ?? 0 }] : []),
    ...(isStaff ? [{ label: 'Face enrolled', value: stats.faceEnrolled ?? '—' }] : []),
    { label: 'Messages analysed', value: stats.messages ?? 0 },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Welcome back, {user.name.split(' ')[0]}</h1>
          <p className="muted">
            {isAdmin && 'Full control: approvals, sessions, moderation and analytics.'}
            {user.role === 'teacher' && 'Host your classes, moderate live sessions and review reports.'}
            {user.role === 'student' && 'Your upcoming classes, attendance and participation at a glance.'}
          </p>
        </div>
        {isStaff && (
          <button className="btn btn-primary" onClick={() => setShowCreate(true)}>＋ New session</button>
        )}
      </div>

      <div className="stat-grid">
        {cards.map(c => (
          <div className="stat-card" key={c.label}>
            <div className="muted small" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>{c.label}</div>
            <div style={{ fontSize: 28, fontWeight: 800, marginTop: 4, color: c.danger ? 'var(--danger)' : 'var(--ink)' }}>{c.value}</div>
          </div>
        ))}
      </div>

      {isAdmin && pending.length > 0 && (
        <div className="card" style={{ padding: 18, marginBottom: 18 }}>
          <div className="spread">
            <h3 style={{ margin: 0 }}>⏳ Pending approvals</h3>
            <span className="badge badge-scheduled">{pending.length} waiting</span>
          </div>
          <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
            {pending.map(u => (
              <div className="row spread" key={u.id} style={{ gap: 10, flexWrap: 'wrap' }}>
                <span className="row" style={{ gap: 10, alignItems: 'center' }}>
                  <Avatar user={u} size="sm" />
                  <span>
                    <b>{u.name}</b> <RoleBadge role={u.role} />
                    <span className="muted small" style={{ display: 'block' }}>{u.email}{u.studentId ? ` · ${u.studentId}` : ''}</span>
                  </span>
                </span>
                <button className="btn btn-primary btn-sm" onClick={() => handleApprove(u)}>Approve access</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="spread" style={{ margin: '6px 0 12px' }}>
        <h2 style={{ margin: 0 }}>Sessions</h2>
        <span className="muted small">{sessions.length} total</span>
      </div>
      {sessions.length === 0 ? (
        <EmptyNote text={isStaff ? 'No sessions yet. Schedule your first class with “New session”.' : 'No classes assigned to you yet. Ask your administrator '} />
      ) : (
        <div className="session-grid">
          {sessions.map(s => (
            <div className="session-card" key={s.id}>
              <div className="spread">
                <span className="badge badge-scheduled">{s.code}</span>
                <SessionBadge status={s.status} />
              </div>
              <h3 style={{ margin: '10px 0 4px' }}>{s.title}</h3>
              <p className="muted small" style={{ margin: 0 }}>{s.subject}</p>
              <div className="session-meta">
                <span>📅 {s.date}</span>
                <span>🕒 {s.startTime} · {s.durationMin} min</span>
                {isStaff && <span>✅ {s.presentCount ?? 0}/{(s.rosterUsers || []).length} present</span>}
              </div>
              {isStaff && (s.rosterUsers || []).length > 0 && (
                <div className="row" style={{ gap: 4, margin: '10px 0' }}>
                  {(s.rosterUsers || []).slice(0, 6).map(u => <Avatar key={u.id} user={u} size="sm" />)}
                  {(s.rosterUsers || []).length > 6 && <span className="muted small">+{(s.rosterUsers || []).length - 6} more</span>}
                </div>
              )}
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                {(isStaff || s.status !== 'ended') && (
                  <button className="btn btn-primary btn-sm" onClick={() => onOpenSession(s)}>
                    {s.status === 'live' ? 'Join live class' : s.status === 'ended' ? 'View classroom' : 'Enter classroom'}
                  </button>
                )}
                {isStaff && s.status === 'scheduled' && (
                  <button className="btn btn-soft btn-sm" onClick={() => handleStart(s)}>Start now</button>
                )}
                {isStaff && s.status === 'live' && (
                  <button className="btn btn-danger btn-sm" onClick={() => handleEnd(s)}>End class</button>
                )}
                {isStaff && (
                  <button className="btn btn-ghost btn-sm" onClick={() => onOpenAnalytics(s)}>Analytics</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid2" style={{ marginTop: 18 }}>
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>{isStaff ? '🚨 Recent violations' : 'Your recent flags'}</h3>
          {violations.length === 0 ? (
            <EmptyNote text="No violations detected. The AI moderator is keeping the room safe." />
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {violations.slice(0, 6).map(v => (
                <div key={v.id} style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10 }}>
                  <div className="row spread" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <RiskBadge level={v.level} risk={v.risk} />
                    <span className="muted small">{v.sessionCode} · <TimeAgo iso={v.at || v.createdAt} /></span>
                  </div>
                  <div style={{ marginTop: 4 }}><b>{v.userName}</b> <span className="muted">“{v.text}”</span></div>
                  {v.explanation && <div className="muted small">{v.explanation}</div>}
                  {isStaff && v.status === 'open' && (
                    <div className="row" style={{ gap: 6, marginTop: 6 }}>
                      <button className="btn btn-soft btn-sm" onClick={() => handleViolation(v, 'warn')}>Warn</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => handleViolation(v, 'dismiss')}>Dismiss</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

          {isStaff ? (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>🙂 Recent attendance</h3>
          {attendance.length === 0 ? (
            <EmptyNote text="No attendance marked yet. Face scans will appear here instantly." />
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {attendance.slice(0, 6).map(r => (
                <div className="row spread" key={r.id} style={{ gap: 8 }}>
                  <span>
                    {r.method === 'face' ? '🙂' : '✍️'} <b>{r.userName || r.name || 'Student'}</b>
                    <span className="muted small" style={{ display: 'block' }}>
                      {r.method === 'face' ? `Face recognised${r.confidence ? ` · ${r.confidence}% match` : ''}` : 'Marked manually'}
                    </span>
                  </span>
                  <TimeAgo iso={r.at || r.markedAt || r.createdAt} />
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
      </div>

      {isAdmin && audits.length > 0 && (
        <div className="card" style={{ padding: 18, marginTop: 18 }}>
          <h3 style={{ marginTop: 0 }}>🔐 Security audit trail</h3>
          <div style={{ display: 'grid', gap: 8, maxHeight: 260, overflowY: 'auto' }}>
            {audits.map(a => (
              <div className="row spread" key={a.id} style={{ gap: 10 }}>
                <span className="small">
                  <span className="badge badge-scheduled">{a.type}</span>{' '}
                  <b>{a.actor}</b> <span className="muted">{a.detail}</span>
                </span>
                <TimeAgo iso={a.at} />
              </div>
            ))}
          </div>
        </div>
      )}

      {showCreate && (
        <Modal title="Schedule a session" subtitle="Students on the roster can join and get face attendance." onClose={() => setShowCreate(false)} wide>
          <form onSubmit={handleCreate} style={{ display: 'grid', gap: 14, marginTop: 10 }}>
            <div className="field">
              <label>Session title</label>
              <input value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Introduction to Neural Networks" required />
            </div>
            <div className="field">
              <label>Subject</label>
              <input value={form.subject} onChange={e => setForm(f => ({ ...f, subject: e.target.value }))} placeholder="e.g. Artificial Intelligence" required />
            </div>
            <div className="grid2">
              <div className="field">
                <label>Date</label>
                <input type="date" value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} required />
              </div>
              <div className="field">
                <label>Start time</label>
                <input type="time" value={form.startTime} onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))} required />
              </div>
            </div>
            <div className="field">
              <label>Duration (minutes)</label>
              <input type="number" min="15" max="300" value={form.durationMin} onChange={e => setForm(f => ({ ...f, durationMin: e.target.value }))} required />
            </div>
            <div className="field">
              <div className="spread" style={{ alignItems: 'center', marginBottom: 6 }}>
                <label>students</label>
                {students.length > 0 && (
                  <label style={{ fontSize: 12, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <input type="checkbox"
                      checked={students.length > 0 && students.every(u => roster.includes(u.id))}
                      onChange={() => {
                        const allSelected = students.every(u => roster.includes(u.id));
                        if (allSelected) {
                          students.forEach(u => toggleRosterId(u.id));
                        } else {
                          students.forEach(u => { if (!roster.includes(u.id)) toggleRosterId(u.id); });
                        }
                      }}
                    />
                    <span>Select All</span>
                  </label>
                )}
              </div>
              {students.length === 0 ? (
                <p className="hint">No students found.</p>
              ) : (
                <div className="checklist">
                  {students.map(u => (
                    <label className="check-item" key={u.id}>
                      <input type="checkbox" checked={roster.includes(u.id)} onChange={() => toggleRosterId(u.id)} />
                      <Avatar user={u} size="sm" />
                      <span>{u.name} <span className="muted small">{u.studentId || ''}</span></span>
                    </label>
                  ))}
                </div>
              )}
            </div>
            <button className="btn btn-primary btn-block" disabled={creating} style={{ padding: '12px 18px' }}>
              {creating ? 'Scheduling…' : 'Schedule session'}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
