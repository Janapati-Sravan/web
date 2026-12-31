import { initials, avatarStyle, riskClass, riskLabel, timeAgo } from '../utils.js';

export function Avatar({ user, size = '' }) {
  const cls = `avatar ${size === 'lg' ? 'avatar-lg' : size === 'sm' ? 'avatar-sm' : ''}`;
  return <span className={cls} style={avatarStyle(user)} title={user?.name || ''}>{initials(user?.name || user?.fullName)}</span>;
}

export function RoleBadge({ role }) {
  const label = role === 'admin' ? 'Admin' : role === 'teacher' ? 'Teacher' : 'Student';
  return <span className={`badge badge-${role}`}>{label}</span>;
}

export function RiskBadge({ level, risk }) {
  return (
    <span className={`badge ${riskClass(level)}`}>
      {riskLabel(level)}{risk != null ? ` · ${risk}%` : ''}
    </span>
  );
}

export function SessionBadge({ status }) {
  if (status === 'live') return <span className="badge badge-live">LIVE</span>;
  if (status === 'ended') return <span className="badge badge-ended">Ended</span>;
  return <span className="badge badge-scheduled">Scheduled</span>;
}

export function ProgressBar({ value, label }) {
  const v = Math.max(0, Math.min(100, value || 0));
  const cls = v >= 70 ? 'high' : v >= 40 ? 'mid' : 'low';
  return (
    <div className="row" style={{ gap: 10 }}>
      <div className="progress" style={{ flex: 1 }}>
        <div className={`progress-bar ${cls}`} style={{ width: `${v}%` }} />
      </div>
      {label != null && <b style={{ fontSize: 13, minWidth: 34 }}>{label}</b>}
    </div>
  );
}

export function EmptyNote({ text }) {
  return <div className="empty-note">{text}</div>;
}

export function TimeAgo({ iso }) {
  return <span title={iso ? new Date(iso).toLocaleString() : ''}>{timeAgo(iso)}</span>;
}

export function Modal({ title, subtitle, onClose, children, wide }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-card" style={wide ? { maxWidth: 720 } : undefined} onClick={e => e.stopPropagation()}>
        <div className="spread" style={{ marginBottom: 6 }}>
          <div>
            <h2>{title}</h2>
            {subtitle && <p className="muted small" style={{ margin: '4px 0 0' }}>{subtitle}</p>}
          </div>
          <button className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close">✕</button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Spinner({ text = 'Loading…' }) {
  return <div className="spinner-page"><span className="spin" /> {text}</div>;
}
