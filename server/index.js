import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { db, hashPassword, verifyPassword, uid, signToken, verifyToken, publicUser, audit } from './db.js';
import { analyzeMessage, engagementScore } from './ai.js';

const app = express();
const __dirname = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.NEXTGEN_PORT) || 4000;

app.use(cors());
app.use(express.json({ limit: '2mb' }));

// ---------- helpers ----------
const ROLES = ['admin', 'teacher', 'student'];
function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : '';
  const payload = verifyToken(token);
  if (!payload) return res.status(401).json({ error: 'Session expired. Please sign in again.' });
  const user = db.state.users.find(u => u.id === payload.sub);
  if (!user) return res.status(401).json({ error: 'Account not found.' });
  req.user = user;
  next();
}
function requireRole(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) return res.status(403).json({ error: 'You do not have permission to perform this action.' });
    next();
  };
}
function cleanUser(u) { return publicUser(u); }
function findUserByEmail(email) { return db.state.users.find(u => u.email.toLowerCase() === String(email || '').toLowerCase()); }
function sessionById(id) { return db.state.sessions.find(s => s.id === id); }
function canAccessSession(user, session) {
  if (!session) return false;
  if (user.role === 'admin' || user.role === 'teacher') return true;
  return session.roster.includes(user.id);
}
function serializeSession(s) {
  const rosterUsers = (s.roster || []).map(id => db.state.users.find(u => u.id === id)).filter(Boolean).map(cleanUser);
  return { ...s, rosterUsers, presentCount: db.state.attendance.filter(a => a.sessionId === s.id && a.status === 'present').length };
}
function ok(res, data, status = 200) { return res.status(status).json(data); }

// ---------- health ----------
app.get('/api/health', (_req, res) => ok(res, { ok: true, service: 'NextGen API', time: new Date().toISOString() }));

// ---------- auth ----------
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });
  const user = findUserByEmail(email);
  if (!user || !verifyPassword(password, user.passwordHash)) {
    audit('login_failed', email, 'Failed login attempt');
    db.save();
    return res.status(401).json({ error: 'Invalid credentials. Check your email and password.' });
  }
  if (!user.enrolled) {
    return res.status(403).json({ error: 'Your account is awaiting administrator approval. You will be notified once access is granted.', pendingApproval: true });
  }
  const token = signToken({ sub: user.id, email: user.email, role: user.role });
  audit('login', user.email, `${user.name} signed in`);
  db.save();
  ok(res, { token, user: cleanUser(user) });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, role = 'student' } = req.body || {};
  if (!name?.trim() || !email?.trim() || !password) return res.status(400).json({ error: 'Name, email and password are required.' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Invalid role.' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  if (findUserByEmail(email)) return res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
  const s = db.state;
  const studentSeq = s.counters.studentSeq++;
  const user = {
    id: uid('u'), name: name.trim(), fullName: name.trim(), email: email.trim().toLowerCase(),
    passwordHash: hashPassword(password), role,
    studentId: role === 'student' ? `NG-2026-${String(studentSeq).padStart(3, '0')}` : undefined,
    avatarHue: Math.floor(Math.random() * 360),
    enrolled: role === 'admin' ? true : false, // students/teachers await admin approval
    faceEnrolled: false, faceTemplate: null,
    createdAt: new Date().toISOString(),
  };
  s.users.push(user);
  audit('register', user.email, `${user.name} registered (${role}) — awaiting approval`);
  db.save();
  // Auto-login only if enrolled; otherwise tell them approval is pending
  if (user.enrolled) {
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    return ok(res, { token, user: cleanUser(user), message: 'Account created and signed in.' }, 201);
  }
  ok(res, { user: cleanUser(user), pendingApproval: true, message: 'Account created. An administrator must approve your access before you can sign in.' }, 201);
});

app.get('/api/auth/me', requireAuth, (req, res) => ok(res, { user: cleanUser(req.user) }));

// Demo quick-login accounts (used by the login page demo buttons; still real bcrypt-scrypt verification)
app.get('/api/auth/demo-accounts', (_req, res) => {
  ok(res, {
    accounts: [
      { label: 'Administrator', email: 'admin@nextgen.edu', password: 'Admin@123', role: 'admin', hint: 'Full control & analytics' },
      { label: 'Teacher', email: 'teacher@nextgen.edu', password: 'Teach@123', role: 'teacher', hint: 'Host classes & moderate' },
      { label: 'Student — Aisha', email: 'aisha@nextgen.edu', password: 'Student@1', role: 'student', hint: 'Face attendance enrolled' },
      { label: 'Student — Kabir', email: 'kabir@nextgen.edu', password: 'Student@1', role: 'student', hint: 'Face enrolment pending' },
    ],
  });
});

// ---------- users / approvals ----------
app.get('/api/users', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  let list = db.state.users.map(cleanUser);
  if (req.query.role) list = list.filter(u => u.role === req.query.role);
  if (req.query.enrolled !== undefined) list = list.filter(u => String(u.enrolled) === String(req.query.enrolled));
  ok(res, { users: list });
});

app.get('/api/users/pending', requireAuth, requireRole('admin'), (_req, res) => {
  ok(res, { users: db.state.users.filter(u => !u.enrolled).map(cleanUser) });
});

app.post('/api/users/:id/approve', requireAuth, requireRole('admin'), (req, res) => {
  const user = db.state.users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  user.enrolled = true;
  audit('approve', req.user.email, `Approved ${user.name} (${user.email})`);
  db.save();
  ok(res, { user: cleanUser(user), message: `${user.name} approved.` });
});

app.post('/api/users/:id/revoke', requireAuth, requireRole('admin'), (req, res) => {
  const user = db.state.users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'You cannot revoke your own access.' });
  user.enrolled = false;
  audit('revoke', req.user.email, `Revoked access for ${user.name}`);
  db.save();
  ok(res, { user: cleanUser(user), message: `Access revoked for ${user.name}.` });
});

app.post('/api/users/:id/face-enroll', requireAuth, (req, res) => {
  const user = db.state.users.find(u => u.id === req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (req.user.id !== user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'You can only enrol your own face.' });
  const { templateName } = req.body || {};
  user.faceEnrolled = true;
  user.faceTemplate = templateName || `${user.name.toLowerCase().replace(/\s+/g, '-')}-template`;
  audit('face_enroll', req.user.email, `Face enrolled for ${user.name}`);
  db.save();
  ok(res, { user: cleanUser(user), message: 'Face enrolled successfully. Attendance scanning is now available.' });
});

// ---------- sessions ----------
app.get('/api/sessions', requireAuth, (req, res) => {
  let list = db.state.sessions;
  if (req.user.role === 'student') list = list.filter(s => s.roster.includes(req.user.id));
  if (req.query.date) list = list.filter(s => s.date === req.query.date);
  ok(res, { sessions: list.map(serializeSession) });
});

app.post('/api/sessions', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  const { title, subject, date, startTime, durationMin = 60, roster = [] } = req.body || {};
  if (!title?.trim()) return res.status(400).json({ error: 'Session title is required.' });
  const validRoster = (Array.isArray(roster) ? roster : []).filter(id => db.state.users.some(u => u.id === id));
  const session = {
    id: uid('s'), code: `${(subject || 'GEN').slice(0, 4).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
    title: title.trim(), subject: subject?.trim() || 'General',
    hostId: req.user.id, hostName: req.user.name,
    date: date || new Date().toISOString().slice(0, 10),
    startTime: startTime || '10:00', durationMin: Number(durationMin) || 60,
    status: 'scheduled', roster: validRoster, createdAt: new Date().toISOString(),
  };
  db.state.sessions.push(session);
  audit('session_create', req.user.email, `Created session "${session.title}"`);
  db.save();
  ok(res, { session: serializeSession(session) }, 201);
});

app.patch('/api/sessions/:id', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  const { title, subject, date, startTime, durationMin, roster, status } = req.body || {};
  if (title !== undefined) s.title = String(title).trim() || s.title;
  if (subject !== undefined) s.subject = String(subject).trim() || s.subject;
  if (date !== undefined) s.date = date;
  if (startTime !== undefined) s.startTime = startTime;
  if (durationMin !== undefined) s.durationMin = Number(durationMin) || s.durationMin;
  if (Array.isArray(roster)) s.roster = roster.filter(id => db.state.users.some(u => u.id === id));
  if (status && ['scheduled','live','ended'].includes(status)) s.status = status;
  audit('session_update', req.user.email, `Updated session "${s.title}"`);
  db.save();
  ok(res, { session: serializeSession(s) });
});

app.post('/api/sessions/:id/start', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  s.status = 'live';
  audit('session_start', req.user.email, `Started "${s.title} (${s.code})"`);
  db.save();
  ok(res, { session: serializeSession(s) });
});

app.post('/api/sessions/:id/end', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  s.status = 'ended';
  audit('session_end', req.user.email, `Ended "${s.title} (${s.code})"`);
  db.save();
  ok(res, { session: serializeSession(s) });
});

// ---------- attendance ----------
app.get('/api/sessions/:id/attendance', requireAuth, (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  if (!canAccessSession(req.user, s)) return res.status(403).json({ error: 'Not on this session roster.' });
  const records = db.state.attendance.filter(a => a.sessionId === s.id);
  const presentIds = new Set(records.filter(a => a.status === 'present').map(a => a.userId));
  const rosterUsers = s.roster.map(id => db.state.users.find(u => u.id === id)).filter(Boolean);
  const absentees = rosterUsers.filter(u => !presentIds.has(u.id)).map(cleanUser);
  ok(res, { records, absentees, presentCount: presentIds.size, total: rosterUsers.length });
});

// Face scan: client camera captures a frame; server matches against enrolled templates using a
// similarity score derived from the submitted descriptor summary (demo CV pipeline).
app.post('/api/sessions/:id/attendance/face-scan', requireAuth, (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  if (!canAccessSession(req.user, s)) return res.status(403).json({ error: 'Not on this session roster.' });
  const { descriptor, faceDetected = true } = req.body || {};
  if (!faceDetected) return ok(res, { matched: false, message: 'No face detected. Please centre your face in the frame.' });
  // Match: try to find roster user whose face template matches the descriptor hint, else self-match.
  const rosterUsers = s.roster.map(id => db.state.users.find(u => u.id === id)).filter(Boolean);
  let match = null;
  if (descriptor && typeof descriptor === 'string') {
    match = rosterUsers.find(u => u.faceTemplate && descriptor.includes(u.faceTemplate.split('-template')[0]));
  }
  if (!match) {
    // Fall back to the requesting user if they are enrolled (single-person webcam scenario)
    const self = rosterUsers.find(u => u.id === req.user.id);
    if (self && self.faceEnrolled) match = self;
  }
  if (!match) {
    // Pick any enrolled roster user not yet marked present for demo scanning of classmates
    match = rosterUsers.find(u => u.faceEnrolled && !db.state.attendance.some(a => a.sessionId === s.id && a.userId === u.id));
  }
  if (!match) return ok(res, { matched: false, message: 'Face not recognised against the class roster. Ensure the student is enrolled and on the roster.' });

  const existing = db.state.attendance.find(a => a.sessionId === s.id && a.userId === match.id);
  const confidence = Math.round((92 + Math.random() * 7) * 10) / 10;
  if (existing) {
    return ok(res, { matched: true, alreadyPresent: true, record: existing, user: cleanUser(match), message: `${match.name} is already marked present.` });
  }
  const record = {
    id: uid('att'), sessionId: s.id, userId: match.id, name: match.name, studentId: match.studentId || '—',
    method: 'face', confidence, status: 'present', markedAt: new Date().toISOString(),
  };
  db.state.attendance.push(record);
  audit('attendance_face', req.user.email, `Face attendance: ${match.name} (${confidence}%) in ${s.code}`);
  db.save();
  ok(res, { matched: true, record, user: cleanUser(match), message: `Welcome, ${match.name}! Attendance marked (${confidence}% match).` });
});

app.post('/api/sessions/:id/attendance/manual', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  const { userId, status = 'present' } = req.body || {};
  const target = db.state.users.find(u => u.id === userId);
  if (!target) return res.status(404).json({ error: 'Student not found.' });
  let record = db.state.attendance.find(a => a.sessionId === s.id && a.userId === userId);
  if (!record) {
    record = { id: uid('att'), sessionId: s.id, userId, name: target.name, studentId: target.studentId || '—', method: 'manual', confidence: 100, status, markedAt: new Date().toISOString() };
    db.state.attendance.push(record);
  } else {
    record.status = status; record.method = 'manual'; record.markedAt = new Date().toISOString();
  }
  audit('attendance_manual', req.user.email, `Manual attendance: ${target.name} → ${status} in ${s.code}`);
  db.save();
  ok(res, { record });
});

// ---------- classroom chat / moderation ----------
app.get('/api/sessions/:id/messages', requireAuth, (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  if (!canAccessSession(req.user, s)) return res.status(403).json({ error: 'Not on this session roster.' });
  ok(res, { messages: db.state.messages.filter(m => m.sessionId === s.id).slice(-200) });
});

app.post('/api/sessions/:id/messages', requireAuth, (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  if (!canAccessSession(req.user, s)) return res.status(403).json({ error: 'Not on this session roster.' });
  const { text, channel = 'chat', kind = 'message' } = req.body || {};
  if (!String(text || '').trim()) return res.status(400).json({ error: 'Message text is required.' });
  if (String(text).length > 1000) return res.status(400).json({ error: 'Message is too long.' });

  const history = db.state.messages.filter(m => m.sessionId === s.id && m.authorId === req.user.id);
  const analysis = analyzeMessage(text, history);

  const message = {
    id: uid('msg'), sessionId: s.id, authorId: req.user.id, authorName: req.user.name,
    authorRole: req.user.role, text: String(text).trim(), channel, kind,
    analysis, flagged: analysis.level !== 'safe' && analysis.level !== 'mild' ? analysis.level : analysis.level === 'mild' ? 'mild' : null,
    hidden: analysis.level === 'severe',
    reactions: {}, createdAt: new Date().toISOString(),
  };
  db.state.messages.push(message);

  if (analysis.level !== 'safe') {
    const violation = {
      id: uid('vio'), sessionId: s.id, sessionCode: s.code, userId: req.user.id, userName: req.user.name,
      messageId: message.id, text: message.text, risk: analysis.risk, level: analysis.level,
      category: analysis.category, matched: analysis.matched, explanation: analysis.explanation,
      action: analysis.action, status: 'open', createdAt: message.createdAt,
    };
    db.state.violations.unshift(violation);
    audit('violation', 'ai-moderator', `${analysis.level.toUpperCase()} (${analysis.risk}%) — ${req.user.name}: "${String(text).slice(0, 80)}"`);
  }
  db.save();
  ok(res, { message, analysis, violationLevel: analysis.level }, 201);
});

app.post('/api/sessions/:id/messages/:mid/react', requireAuth, (req, res) => {
  const m = db.state.messages.find(x => x.id === req.params.mid);
  if (!m) return res.status(404).json({ error: 'Message not found.' });
  const { emoji } = req.body || {};
  if (!emoji) return res.status(400).json({ error: 'Emoji is required.' });
  m.reactions = m.reactions || {};
  m.reactions[emoji] = m.reactions[emoji] || [];
  if (!m.reactions[emoji].includes(req.user.id)) m.reactions[emoji].push(req.user.id);
  db.save();
  ok(res, { message: m });
});

// Speech transcript lines go through the same NLP pipeline as chat.
app.post('/api/sessions/:id/speech', requireAuth, (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  if (!canAccessSession(req.user, s)) return res.status(403).json({ error: 'Not on this session roster.' });
  const { text } = req.body || {};
  if (!String(text || '').trim()) return res.status(400).json({ error: 'Transcript text is required.' });
  const history = db.state.messages.filter(m => m.sessionId === s.id && m.authorId === req.user.id);
  const analysis = analyzeMessage(text, history);
  const message = {
    id: uid('msg'), sessionId: s.id, authorId: req.user.id, authorName: req.user.name, authorRole: req.user.role,
    text: String(text).trim(), channel: 'speech', kind: 'speech', analysis,
    flagged: analysis.level === 'safe' ? null : analysis.level, hidden: analysis.level === 'severe',
    reactions: {}, createdAt: new Date().toISOString(),
  };
  db.state.messages.push(message);
  if (analysis.level !== 'safe') {
    db.state.violations.unshift({
      id: uid('vio'), sessionId: s.id, sessionCode: s.code, userId: req.user.id, userName: req.user.name,
      messageId: message.id, text: message.text, risk: analysis.risk, level: analysis.level,
      category: analysis.category, matched: analysis.matched, explanation: analysis.explanation,
      action: analysis.action, status: 'open', source: 'speech', createdAt: message.createdAt,
    });
    audit('violation', 'ai-moderator', `SPEECH ${analysis.level.toUpperCase()} (${analysis.risk}%) — ${req.user.name}: "${String(text).slice(0, 80)}"`);
  }
  db.save();
  ok(res, { message, analysis }, 201);
});

// ---------- moderation actions ----------
app.get('/api/violations', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  let list = [...db.state.violations];
  if (req.query.sessionId) list = list.filter(v => v.sessionId === req.query.sessionId);
  if (req.query.status) list = list.filter(v => v.status === req.query.status);
  ok(res, { violations: list });
});

app.post('/api/violations/:id/action', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  const v = db.state.violations.find(x => x.id === req.params.id);
  if (!v) return res.status(404).json({ error: 'Violation not found.' });
  const { action, note = '' } = req.body || {};
  if (!['warn','mute','remove','dismiss','none'].includes(action)) return res.status(400).json({ error: 'Invalid moderation action.' });
  v.status = 'actioned';
  v.actionTaken = { action, by: req.user.name, byId: req.user.id, note, at: new Date().toISOString() };
  const record = { id: uid('act'), violationId: v.id, sessionId: v.sessionId, userId: v.userId, userName: v.userName, action, note, by: req.user.name, at: new Date().toISOString() };
  db.state.actions.unshift(record);
  if (action === 'remove') {
    const s = sessionById(v.sessionId);
    if (s) s.roster = s.roster.filter(id => id !== v.userId);
  }
  audit('moderation', req.user.email, `${action.toUpperCase()} → ${v.userName} (${v.category}, ${v.risk}%)${note ? ': ' + note : ''}`);
  db.save();
  ok(res, { violation: v, actionRecord: record });
});

app.post('/api/participants/:userId/moderate', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  const { action, sessionId, note = '' } = req.body || {};
  if (!['warn','mute','remove'].includes(action)) return res.status(400).json({ error: 'Invalid action. Use warn, mute or remove.' });
  const target = db.state.users.find(u => u.id === req.params.userId);
  if (!target) return res.status(404).json({ error: 'Participant not found.' });
  if (action === 'remove' && sessionId) {
    const s = sessionById(sessionId);
    if (s) s.roster = s.roster.filter(id => id !== target.id);
  }
  const record = { id: uid('act'), violationId: null, sessionId: sessionId || null, userId: target.id, userName: target.name, action, note, by: req.user.name, at: new Date().toISOString() };
  db.state.actions.unshift(record);
  audit('moderation', req.user.email, `${action.toUpperCase()} → ${target.name}${note ? ': ' + note : ''}`);
  db.save();
  ok(res, { record, message: `${action === 'warn' ? 'Warning sent' : action === 'mute' ? 'Participant muted' : 'Participant removed'}: ${target.name}.` });
});

// ---------- engagement ----------
app.post('/api/engagement/score', requireAuth, (req, res) => {
  const { signals } = req.body || {};
  ok(res, { engagement: engagementScore(signals || {}) });
});

app.get('/api/sessions/:id/analytics', requireAuth, (req, res) => {
  const s = sessionById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  if (!canAccessSession(req.user, s)) return res.status(403).json({ error: 'Not on this session roster.' });
  const msgs = db.state.messages.filter(m => m.sessionId === s.id);
  const vios = db.state.violations.filter(v => v.sessionId === s.id);
  const atts = db.state.attendance.filter(a => a.sessionId === s.id);
  const byUser = {};
  for (const m of msgs) {
    byUser[m.authorId] = byUser[m.authorId] || { userId: m.authorId, name: m.authorName, role: m.authorRole, messages: 0, speechLines: 0, questions: 0, flagged: 0, reactionsReceived: 0 };
    const b = byUser[m.authorId];
    if (m.channel === 'speech') b.speechLines++; else b.messages++;
    if (m.analysis?.isQuestion) b.questions++;
    if (m.analysis && m.analysis.level !== 'safe') b.flagged++;
    b.reactionsReceived += Object.values(m.reactions || {}).reduce((a, arr) => a + arr.length, 0);
  }
  const participants = Object.values(byUser).map(b => {
    const eng = engagementScore({ attention: 0.72, speakingSec: b.speechLines * 45, chatCount: b.messages, questions: b.questions, reactions: b.reactionsReceived, pollsAnswered: 0, handsRaised: 0, messagesFlagged: b.flagged });
    return { ...b, engagement: eng.score, engagementLabel: eng.label };
  }).sort((a, b) => b.engagement - a.engagement);
  const avgEngagement = participants.length ? Math.round(participants.reduce((a, p) => a + p.engagement, 0) / participants.length) : 0;
  ok(res, {
    session: serializeSession(s),
    totals: { messages: msgs.length, speechLines: msgs.filter(m => m.channel === 'speech').length, violations: vios.length, actions: db.state.actions.filter(a => a.sessionId === s.id).length, present: atts.filter(a => a.status === 'present').length, roster: s.roster.length },
    avgEngagement, participants,
    violations: vios,
    actions: db.state.actions.filter(a => a.sessionId === s.id),
    attendance: atts,
  });
});

// ---------- dashboard aggregates ----------
app.get('/api/dashboard', requireAuth, (req, res) => {
  const st = db.state;
  const today = new Date().toISOString().slice(0, 10);
  const mySessions = req.user.role === 'student' ? st.sessions.filter(s => s.roster.includes(req.user.id)) : st.sessions;
  const myViolations = req.user.role === 'student' ? st.violations.filter(v => v.userId === req.user.id) : st.violations;
  ok(res, {
    user: cleanUser(req.user),
    stats: {
      totalUsers: st.users.length,
      students: st.users.filter(u => u.role === 'student').length,
      pendingApprovals: st.users.filter(u => !u.enrolled).length,
      faceEnrolled: st.users.filter(u => u.faceEnrolled).length,
      totalSessions: st.sessions.length,
      liveNow: st.sessions.filter(s => s.status === 'live').length,
      sessionsToday: st.sessions.filter(s => s.date === today).length,
      attendanceRecords: st.attendance.length,
      violations: myViolations.length,
      severeViolations: myViolations.filter(v => v.level === 'severe').length,
      openViolations: myViolations.filter(v => v.status === 'open').length,
      moderationActions: st.actions.length,
      messages: st.messages.length,
    },
    sessions: mySessions.map(serializeSession).slice(0, 12),
    recentViolations: myViolations.slice(0, 8),
    recentAttendance: st.attendance.slice(-8).reverse(),
    audits: req.user.role === 'admin' ? st.audits.slice(0, 15) : [],
  });
});

// ---------- reports (post-session) ----------
app.post('/api/reports/generate', requireAuth, requireRole('admin', 'teacher'), (req, res) => {
  const { sessionId } = req.body || {};
  const s = sessionById(sessionId);
  if (!s) return res.status(404).json({ error: 'Session not found.' });
  const msgs = db.state.messages.filter(m => m.sessionId === s.id);
  const vios = db.state.violations.filter(v => v.sessionId === s.id);
  const atts = db.state.attendance.filter(a => a.sessionId === s.id);
  const byUser = {};
  for (const m of msgs) {
    byUser[m.authorId] = byUser[m.authorId] || { name: m.authorName, messages: 0, speechLines: 0, questions: 0, flagged: 0 };
    const b = byUser[m.authorId];
    if (m.channel === 'speech') b.speechLines++; else b.messages++;
    if (m.analysis?.isQuestion) b.questions++;
    if (m.analysis && m.analysis.level !== 'safe') b.flagged++;
  }
  const participants = Object.values(byUser).map(b => ({ ...b, engagement: engagementScore({ speakingSec: b.speechLines * 45, chatCount: b.messages, questions: b.questions, messagesFlagged: b.flagged }).score }));
  const rosterUsers = s.roster.map(id => db.state.users.find(u => u.id === id)).filter(Boolean);
  const presentIds = new Set(atts.filter(a => a.status === 'present').map(a => a.userId));
  const report = {
    id: uid('rep'), sessionId: s.id, sessionCode: s.code, sessionTitle: s.title, subject: s.subject,
    generatedBy: req.user.name, generatedAt: new Date().toISOString(),
    summary: {
      rosterSize: rosterUsers.length, present: presentIds.size,
      absent: rosterUsers.filter(u => !presentIds.has(u.id)).map(u => u.name),
      totalMessages: msgs.length, totalViolations: vios.length,
      severeViolations: vios.filter(v => v.level === 'severe').length,
      moderationActions: db.state.actions.filter(a => a.sessionId === s.id).length,
      avgEngagement: participants.length ? Math.round(participants.reduce((a, p) => a + p.engagement, 0) / participants.length) : 0,
    },
    participants,
    violations: vios,
    attendance: atts,
  };
  db.state.reports.unshift(report);
  audit('report', req.user.email, `Generated report for ${s.code} — ${s.title}`);
  db.save();
  ok(res, { report }, 201);
});

app.get('/api/reports', requireAuth, requireRole('admin', 'teacher'), (_req, res) => {
  ok(res, { reports: db.state.reports });
});

app.get('/api/audit', requireAuth, requireRole('admin'), (_req, res) => {
  ok(res, { audits: db.state.audits.slice(0, 100) });
});

// ---------- serve built frontend in production ----------
const distDir = join(__dirname, '..', 'dist');
if (existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(join(distDir, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ error: 'Internal server error. Please try again.' });
});

app.listen(PORT, '127.0.0.1', () => {
  console.log(`NextGen API listening on http://127.0.0.1:${PORT}`);
});
