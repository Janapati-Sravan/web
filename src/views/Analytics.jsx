import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { Avatar, EmptyNote, Modal, ProgressBar, RiskBadge, RoleBadge, SessionBadge, Spinner, TimeAgo } from '../components/Bits.jsx';
import { downloadText, fmtDateTime, toCSV } from '../utils.js';

export default function Analytics({ session, user, onBack, notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);
  const [pastReports, setPastReports] = useState([]);
  const [generating, setGenerating] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await api.sessionAnalytics(session.id);
      setData(d);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [session.id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    api.reports().then(d => setPastReports((d.reports || []).filter(r => r.sessionId === session.id))).catch(() => {});
  }, [session.id]);

  async function generate() {
    setGenerating(true);
    try {
      const d = await api.generateReport(session.id);
      setReport(d.report);
      notify('📄 Report generated and saved.');
      api.reports().then(r => setPastReports((r.reports || []).filter(x => x.sessionId === session.id))).catch(() => {});
    } catch (e) {
      notify(e.message, 'danger');
    } finally {
      setGenerating(false);
    }
  }

  function exportParticipants() {
    const rows = [['Name', 'Role', 'Messages', 'Speech lines', 'Questions', 'Flagged', 'Reactions received', 'Engagement', 'Engagement label']];
    (data?.participants || []).forEach(p => rows.push([p.name, p.role, p.messages, p.speechLines, p.questions, p.flagged, p.reactionsReceived, p.engagement, p.engagementLabel]));
    downloadText(`${session.code}-participation.csv`, toCSV(rows), 'text/csv');
  }

  function exportViolations() {
    const rows = [['User', 'Text', 'Risk %', 'Level', 'Category', 'Explanation', 'Status', 'Action taken']];
    (data?.violations || []).forEach(v => rows.push([v.userName, v.text, v.risk, v.level, v.category, v.explanation, v.status, v.actionTaken || '']));
    downloadText(`${session.code}-violations.csv`, toCSV(rows), 'text/csv');
  }

  function exportAttendance() {
    const rows = [['Name', 'Status', 'Method', 'Confidence %', 'Marked at']];
    (data?.attendance || []).forEach(r => rows.push([r.userName || r.name || '', r.status, r.method, r.confidence ?? '', r.at || r.markedAt || r.createdAt || '']));
    downloadText(`${session.code}-attendance.csv`, toCSV(rows), 'text/csv');
  }

  if (loading) return <Spinner text="Building analytics…" />;
  if (error) {
    return (
      <div>
        <div className="alert alert-error">{error}</div>
        <button className="btn btn-primary" onClick={load}>Retry</button>
      </div>
    );
  }

  const s = data?.session || session;
  const totals = data?.totals || {};
  const participants = data?.participants || [];
  const violations = data?.violations || [];
  const actions = data?.actions || [];
  const attendance = data?.attendance || [];
  const presentNames = new Set(attendance.filter(r => r.status === 'present').map(r => r.userId));

  const cards = [
    { label: 'Chat messages', value: totals.messages ?? 0 },
    { label: 'Speech lines', value: totals.speechLines ?? 0 },
    { label: 'Avg engagement', value: data?.avgEngagement != null ? `${data.avgEngagement}%` : '—' },
    { label: 'Present', value: `${totals.present ?? 0}/${totals.roster ?? 0}` },
    { label: 'Violations', value: totals.violations ?? 0, danger: (totals.violations || 0) > 0 },
    { label: 'Moderation actions', value: totals.actions ?? 0 },
  ];

  return (
    <div>
      <div className="page-head">
        <div>
          <button className="btn btn-ghost btn-sm" onClick={onBack} style={{ marginBottom: 6 }}>← Back</button>
          <h1 style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {s.title} <SessionBadge status={s.status} />
          </h1>
          <p className="muted" style={{ margin: 0 }}>{s.code} · {s.subject} · {s.date} {s.startTime}</p>
        </div>
        <button className="btn btn-primary" disabled={generating} onClick={generate}>
          {generating ? 'Generating…' : '📄 Generate report'}
        </button>
      </div>

      <div className="stat-grid">
        {cards.map(c => (
          <div className="stat-card" key={c.label}>
            <div className="muted small" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.4 }}>{c.label}</div>
            <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4, color: c.danger ? 'var(--danger)' : 'var(--ink)' }}>{c.value}</div>
          </div>
        ))}
      </div>

      <div className="card" style={{ padding: 18, marginBottom: 18 }}>
        <div className="spread">
          <h3 style={{ margin: 0 }}>🧑‍🤝‍🧑 Participation &amp; engagement</h3>
          <button className="btn btn-soft btn-sm" onClick={exportParticipants}>⬇ Export CSV</button>
        </div>
        {participants.length === 0 ? (
          <EmptyNote text="No participation data yet for this session." />
        ) : (
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="table">
              <thead>
                <tr><th>Name</th><th>Role</th><th>Msgs</th><th>Speech</th><th>Questions</th><th>Flagged</th><th>Reactions</th><th style={{ minWidth: 180 }}>Engagement</th></tr>
              </thead>
              <tbody>
                {participants.map(p => (
                  <tr key={p.userId}>
                    <td>
                      <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                        <Avatar user={{ name: p.name }} size="sm" />
                        <span><b>{p.name}</b>{presentNames.has(p.userId) && <span className="muted small" style={{ display: 'block' }}>present</span>}</span>
                      </span>
                    </td>
                    <td><RoleBadge role={p.role} /></td>
                    <td>{p.messages}</td>
                    <td>{p.speechLines}</td>
                    <td>{p.questions}</td>
                    <td>{p.flagged > 0 ? <span style={{ color: 'var(--danger)', fontWeight: 700 }}>{p.flagged}</span> : 0}</td>
                    <td>{p.reactionsReceived}</td>
                    <td>
                      <ProgressBar value={p.engagement} label={`${p.engagement}%`} />
                      <span className="muted small">{p.engagementLabel}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="grid2">
        <div className="card" style={{ padding: 18 }}>
          <div className="spread">
            <h3 style={{ margin: 0 }}>🚨 Violations ({violations.length})</h3>
            <button className="btn btn-soft btn-sm" onClick={exportViolations}>⬇ CSV</button>
          </div>
          {violations.length === 0 ? (
            <EmptyNote text="No violations detected in this session. 🎉" />
          ) : (
            <div style={{ display: 'grid', gap: 10, marginTop: 12 }}>
              {violations.map(v => (
                <div key={v.id} style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10 }}>
                  <div className="row spread" style={{ gap: 8, flexWrap: 'wrap' }}>
                    <RiskBadge level={v.level} risk={v.risk} />
                    <span className="muted small">{v.status}{v.actionTaken ? ` · ${v.actionTaken}` : ''} · <TimeAgo iso={v.at || v.createdAt} /></span>
                  </div>
                  <div style={{ marginTop: 4 }}><b>{v.userName}</b> <span className="muted">“{v.text}”</span></div>
                  <div className="muted small">{v.category} — {v.explanation}</div>
                </div>
              ))}
            </div>
          )}
          {actions.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <h4 style={{ margin: '0 0 6px' }}>Moderation actions</h4>
              {actions.map(a => (
                <div className="small" key={a.id}><b>{a.action}</b> on {a.userName} by {a.by} · <TimeAgo iso={a.at} /></div>
              ))}
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div className="spread">
            <h3 style={{ margin: 0 }}>🙂 Attendance ({attendance.filter(r => r.status === 'present').length} present)</h3>
            <button className="btn btn-soft btn-sm" onClick={exportAttendance}>⬇ CSV</button>
          </div>
          {attendance.length === 0 ? (
            <EmptyNote text="No attendance records for this session yet." />
          ) : (
            <div style={{ display: 'grid', gap: 8, marginTop: 12 }}>
              {attendance.map(r => (
                <div className="row spread" key={r.id}>
                  <span>{r.method === 'face' ? '🙂' : '✍️'} <b>{r.userName || r.name}</b> <span className="muted small">{r.status}{r.confidence ? ` · ${r.confidence}%` : ''}</span></span>
                  <TimeAgo iso={r.at || r.markedAt || r.createdAt} />
                </div>
              ))}
            </div>
          )}
          {pastReports.length > 0 && (
            <div style={{ marginTop: 14 }}>
              <h4 style={{ margin: '0 0 6px' }}>Saved reports</h4>
              {pastReports.map(r => (
                <div className="row spread small" key={r.id}>
                  <span>📄 {fmtDateTime(r.generatedAt)} by {r.generatedBy}</span>
                  <button className="btn btn-ghost btn-sm" onClick={() => setReport(r)}>View</button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {report && (
        <Modal title={`Session report · ${report.sessionCode}`} subtitle={`${report.sessionTitle} — generated ${fmtDateTime(report.generatedAt)} by ${report.generatedBy}`} onClose={() => setReport(null)} wide>
          <div className="stat-grid" style={{ marginTop: 8 }}>
            <div className="stat-card"><div className="muted small">Present</div><b>{report.summary?.present}/{report.summary?.rosterSize}</b></div>
            <div className="stat-card"><div className="muted small">Messages</div><b>{report.summary?.totalMessages}</b></div>
            <div className="stat-card"><div className="muted small">Violations</div><b>{report.summary?.totalViolations} ({report.summary?.severeViolations} severe)</b></div>
            <div className="stat-card"><div className="muted small">Avg engagement</div><b>{report.summary?.avgEngagement}%</b></div>
          </div>
          <p className="small" style={{ marginTop: 12 }}>
            <b>Absent:</b> {(report.summary?.absent || []).length ? report.summary.absent.join(', ') : 'None — full attendance 🎉'}
          </p>
          <p className="small muted">
            Moderation actions taken: {report.summary?.moderationActions}. Full participation, violation and attendance tables are available via the CSV exports above.
          </p>
          <button className="btn btn-primary" onClick={() => setReport(null)}>Done</button>
        </Modal>
      )}
    </div>
  );
}
