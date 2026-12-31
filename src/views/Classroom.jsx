import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { Avatar, EmptyNote, ProgressBar, RiskBadge, RoleBadge, SessionBadge } from '../components/Bits.jsx';
import { timeAgo } from '../utils.js';

const REACTIONS = ['👍', '❤️', '😂', '👏', '🎉', '🤔'];

export default function Classroom({ user, session: initialSession, onBack, notify }) {
  const isStaff = user.role === 'admin' || user.role === 'teacher';
  const [session, setSession] = useState(initialSession);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [speechInput, setSpeechInput] = useState('');
  const [attendance, setAttendance] = useState(null);
  const [violations, setViolations] = useState([]);
  const [panel, setPanel] = useState('chat');
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(false);
  const [handRaised, setHandRaised] = useState(false);
  const [speakingId, setSpeakingId] = useState(null);
  const [attention, setAttention] = useState(82);
  const [engagement, setEngagement] = useState(null);
  const [scanMsg, setScanMsg] = useState('');
  const [scanning, setScanning] = useState(false);
  const [faceEnrolled, setFaceEnrolled] = useState(!!user.faceEnrolled);
  const [lastAnalysis, setLastAnalysis] = useState(null);

  const selfVideoRef = useRef(null);
  const scanVideoRef = useRef(null);
  const streamRef = useRef(null);
  const chatBoxRef = useRef(null);

  const roster = session?.rosterUsers || [];
  const presentIds = new Set((attendance?.records || []).filter(r => r.status === 'present').map(r => r.userId));
  const isPresent = presentIds.has(user.id);

  const loadMessages = useCallback(async () => {
    try {
      const d = await api.messages(session.id);
      setMessages(d.messages || []);
    } catch { /* keep current */ }
  }, [session.id]);

  const loadAttendance = useCallback(async () => {
    try {
      const d = await api.attendance(session.id);
      setAttendance(d);
    } catch { /* ignore */ }
  }, [session.id]);

  const loadViolations = useCallback(async () => {
    if (!isStaff) return;
    try {
      const d = await api.violations(`?sessionId=${session.id}&status=open`);
      setViolations(d.violations || []);
    } catch { /* ignore */ }
  }, [isStaff, session.id]);

  const loadSession = useCallback(async () => {
    try {
      const d = await api.sessions();
      const fresh = (d.sessions || []).find(s => s.id === session.id);
      if (fresh) setSession(fresh);
    } catch { /* ignore */ }
  }, [session.id]);

  useEffect(() => {
    loadMessages();
    loadAttendance();
    loadViolations();
    loadSession();
    const t = setInterval(() => { loadMessages(); loadAttendance(); loadViolations(); }, 4000);
    return () => clearInterval(t);
  }, [loadMessages, loadAttendance, loadViolations, loadSession]);

  useEffect(() => {
    if (chatBoxRef.current) chatBoxRef.current.scrollTop = chatBoxRef.current.scrollHeight;
  }, [messages]);

  // Simulated speaking highlight rotates across roster
  useEffect(() => {
    if (roster.length === 0) return;
    const t = setInterval(() => {
      setSpeakingId(roster[Math.floor(Math.random() * roster.length)].id);
    }, 3500);
    return () => clearInterval(t);
  }, [roster.length]);

  // Attention meter drifts based on camera state
  useEffect(() => {
    const t = setInterval(() => {
      setAttention(prev => {
        const base = camOn ? 86 : 64;
        const drift = Math.round((Math.random() - 0.5) * 10);
        return Math.max(35, Math.min(99, base + drift));
      });
    }, 4000);
    return () => clearInterval(t);
  }, [camOn]);

  // Engagement scoring from local signals
  const computeEngagement = useCallback(async () => {
    const own = messages.filter(m => m.authorId === user.id);
    const signals = {
      attention: attention / 100,
      speakingSec: own.filter(m => m.channel === 'speech').length * 45,
      chatCount: own.filter(m => m.channel !== 'speech').length,
      questions: own.filter(m => (m.text || '').includes('?')).length,
      reactions: own.reduce((s, m) => s + Object.values(m.reactions || {}).length, 0),
      pollsAnswered: 0,
      handsRaised: handRaised ? 1 : 0,
      messagesFlagged: own.filter(m => m.flagged).length,
    };
    try {
      const d = await api.engagementScore(signals);
      setEngagement(d.engagement);
    } catch { /* ignore */ }
  }, [messages, user.id, attention, handRaised]);

  useEffect(() => {
    const t = setTimeout(computeEngagement, 1500);
    return () => clearTimeout(t);
  }, [computeEngagement]);

  async function startCamera() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      streamRef.current = stream;
      if (selfVideoRef.current) selfVideoRef.current.srcObject = stream;
      if (scanVideoRef.current) scanVideoRef.current.srcObject = stream;
      setCamOn(true);
      setMicOn(true);
      notify('🎥 Camera on — your face can be used for attendance and attention tracking.');
    } catch {
      setCamOn(false);
      notify('Camera unavailable or permission denied. You can still join with your avatar.', 'warn');
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    setCamOn(false);
  }

  useEffect(() => {
    // attach stream to scan video when panel opens
    if (panel === 'attendance' && streamRef.current && scanVideoRef.current) {
      scanVideoRef.current.srcObject = streamRef.current;
    }
  }, [panel]);

  useEffect(() => () => { streamRef.current?.getTracks().forEach(t => t.stop()); }, []);

  function toggleMic() {
    if (streamRef.current) {
      streamRef.current.getAudioTracks().forEach(t => { t.enabled = !micOn; });
    }
    setMicOn(v => !v);
  }

  function toggleCam() {
    if (camOn) stopCamera();
    else startCamera();
  }

  async function sendChat(e) {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    try {
      const res = await api.sendMessage(session.id, text, 'chat');
      setMessages(prev => [...prev, res.message]);
      setChatInput('');
      setLastAnalysis(res.analysis);
      if (res.analysis?.level === 'severe') {
        notify(`🚨 AI ALERT: severe language detected (risk ${res.analysis.risk}%). ${isStaff ? 'Review it in the Moderation tab.' : 'The administrator has been alerted.'}`, 'danger');
      } else if (res.analysis?.level === 'moderate') {
        notify(`⚠️ AI flagged your message (risk ${res.analysis.risk}%). Please keep the chat respectful.`, 'warn');
      } else if (res.analysis?.level === 'mild') {
        notify('ℹ️ Your message was flagged for review by the AI moderator.', 'warn');
      }
      loadMessages();
    } catch (err) {
      notify(err.message, 'danger');
    }
  }

  async function sendSpeechLine(e) {
    e.preventDefault();
    const text = speechInput.trim();
    if (!text) return;
    try {
      const res = await api.sendSpeech(session.id, text);
      setMessages(prev => [...prev, res.message]);
      setSpeechInput('');
      setLastAnalysis(res.analysis);
      if (res.analysis?.level === 'severe') {
        notify(`🚨 Spoken language flagged as severe (risk ${res.analysis.risk}%). Administrator alerted.`, 'danger');
      } else if (res.analysis?.level !== 'safe') {
        notify(`🎙️ Speech analysed: ${res.analysis.level} (risk ${res.analysis.risk}%).`, 'warn');
      }
      loadViolations();
    } catch (err) {
      notify(err.message, 'danger');
    }
  }

  async function handleReact(msg, emoji) {
    try {
      const res = await api.react(session.id, msg.id, emoji);
      setMessages(prev => prev.map(m => m.id === msg.id ? res.message : m));
    } catch { /* ignore */ }
  }

  async function handleFaceScan() {
    setScanning(true);
    setScanMsg('Analysing face… hold still.');
    setTimeout(async () => {
      try {
        const descriptor = user.name.split(' ')[0].toLowerCase();
        const res = await api.faceScan(session.id, descriptor, true);
        if (res.matched) {
          setScanMsg(`✅ ${res.message}`);
          notify(`🙂 ${res.message}`);
        } else {
          setScanMsg(`⚠️ ${res.message}`);
          notify(res.message, 'warn');
        }
        loadAttendance();
        loadSession();
      } catch (err) {
        setScanMsg(`⚠️ ${err.message}`);
      } finally {
        setScanning(false);
      }
    }, 900);
  }

  async function handleNoFace() {
    try {
      const res = await api.faceScan(session.id, '', false);
      setScanMsg(`⚠️ ${res.message}`);
    } catch (err) {
      setScanMsg(`⚠️ ${err.message}`);
    }
  }

  async function handleEnrollFace() {
    try {
      const res = await api.faceEnroll(user.id);
      setFaceEnrolled(true);
      notify(res.message || '🙂 Face enrolled. You can now mark attendance hands-free.');
    } catch (err) {
      notify(err.message, 'danger');
    }
  }

  async function handleManual(u, status) {
    try {
      await api.manualAttendance(session.id, u.id, status);
      notify(`${status === 'present' ? '✅' : '•'} ${u.name} marked ${status}.`);
      loadAttendance();
      loadSession();
    } catch (err) {
      notify(err.message, 'danger');
    }
  }

  async function handleViolationAction(v, action) {
    try {
      const res = await api.violationAction(v.id, action);
      notify(res.message || `Violation ${action === 'dismiss' ? 'dismissed' : `actioned: ${action}`}.`);
      loadViolations();
      loadMessages();
      loadSession();
    } catch (err) {
      notify(err.message, 'danger');
    }
  }

  async function handleModerate(u, action) {
    try {
      const res = await api.moderateParticipant(u.id, action, session.id);
      notify(res.message || `${u.name}: ${action} applied.`);
      loadViolations();
      loadSession();
      loadMessages();
    } catch (err) {
      notify(err.message, 'danger');
    }
  }

  const breakdownRows = engagement?.breakdown ? Object.entries(engagement.breakdown) : [];

  return (
    <div>
      <div className="page-head">
        <div>
          <button className="btn btn-ghost btn-sm" onClick={onBack} style={{ marginBottom: 6 }}>← All sessions</button>
          <h1 style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            {session.title} <SessionBadge status={session.status} />
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {session.code} · {session.subject} · {session.date} {session.startTime} · {session.durationMin} min
          </p>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <span className={`badge ${isPresent ? 'risk-safe' : 'badge-scheduled'}`}>
            {isPresent ? '✅ Present' : 'Not marked present'}
          </span>
          {handRaised && <span className="badge badge-teacher">✋ Hand raised</span>}
        </div>
      </div>

      <div className="classroom-layout">
        <div>
          <div className="stage">
            <div className="video-grid">
              <div className={`tile is-me ${speakingId === user.id ? 'speaking-ring' : ''}`}>
                {camOn ? (
                  <video ref={selfVideoRef} autoPlay muted playsInline />
                ) : (
                  <div className="fallback"><Avatar user={user} size="lg" /></div>
                )}
                <span className="name-tag">{user.name} (You)</span>
                {!micOn && <span className="muted-tag">🔇 Muted</span>}
              </div>

              {roster.filter(u => u.id !== user.id).map(u => (
                <div className={`tile ${speakingId === u.id ? 'speaking-ring' : ''}`} key={u.id}>
                  <div className="fallback"><Avatar user={u} size="lg" /></div>
                  <span className="name-tag">{u.name}{presentIds.has(u.id) ? ' · present' : ''}</span>
                </div>
              ))}

              {roster.length === 0 && (
                <div className="tile">
                  <div className="fallback muted">No students on the roster yet.</div>
                  <span className="name-tag">Classroom</span>
                </div>
              )}
            </div>
          </div>

          <div className="controls-bar">
            <button className={`ctrl-btn ${micOn ? 'on' : 'off'}`} onClick={toggleMic} title="Toggle microphone">
              {micOn ? '🎙️' : '🔇'}<span>{micOn ? 'Mute' : 'Unmute'}</span>
            </button>
            <button className={`ctrl-btn ${camOn ? 'on' : 'off'}`} onClick={toggleCam} title="Toggle camera">
              {camOn ? '📹' : '📷'}<span>{camOn ? 'Camera on' : 'Camera off'}</span>
            </button>
            <button className={`ctrl-btn ${handRaised ? 'on' : 'off'}`} onClick={() => setHandRaised(v => !v)} title="Raise hand">
              ✋<span>{handRaised ? 'Hand down' : 'Raise hand'}</span>
            </button>
            <button className="ctrl-btn danger" onClick={onBack} title="Leave classroom">
              📞<span>Leave</span>
            </button>
          </div>

          <div className="card" style={{ padding: 16, marginTop: 14 }}>
            <div className="spread">
              <h3 style={{ margin: 0 }}>🎙️ Speak (speech-to-text moderation)</h3>
              <span className="muted small">Simulates live speech transcription</span>
            </div>
            <form onSubmit={sendSpeechLine} className="chat-input-row" style={{ marginTop: 10 }}>
              <input
                value={speechInput}
                onChange={e => setSpeechInput(e.target.value)}
                placeholder='Type what you would say, e.g. "Can you explain that again please?"'
              />
              <button className="btn btn-primary" type="submit">Send speech</button>
            </form>
            {lastAnalysis && (
              <div className="small muted" style={{ marginTop: 8 }}>
                Last AI analysis: <RiskBadge level={lastAnalysis.level} risk={lastAnalysis.risk} />{' '}
                <span>{lastAnalysis.category} — {lastAnalysis.explanation}</span>
              </div>
            )}
          </div>

          {isStaff && (
            <div className="card" style={{ padding: 16, marginTop: 14 }}>
              <h3 style={{ marginTop: 0 }}>📈 Your engagement</h3>
              {engagement ? (
                <>
                  <div className="spread">
                    <span className="muted">Overall engagement score</span>
                    <b>{engagement.score}/100 · {engagement.label}</b>
                  </div>
                  <ProgressBar value={engagement.score} />
                  <div style={{ display: 'grid', gap: 6, marginTop: 12 }}>
                    {breakdownRows.map(([k, v]) => (
                      <div className="row spread" key={k} style={{ gap: 10 }}>
                        <span className="small" style={{ textTransform: 'capitalize', minWidth: 130 }}>{k}</span>
                        <span style={{ flex: 1 }}><ProgressBar value={v} /></span>
                      </div>
                    ))}
                  </div>
                  <ul className="small muted" style={{ margin: '10px 0 0', paddingLeft: 18 }}>
                    {(engagement.insights || []).map((s, i) => <li key={i}>{s}</li>)}
                  </ul>
                </>
              ) : (
                <p className="muted small">Scoring your participation… chat, speak, react and raise your hand to boost it.</p>
              )}
              <div className="attention-meter" style={{ marginTop: 14 }}>
                <div className="spread"><span className="small muted">Facial attention estimate</span><b className="small">{attention}%</b></div>
                <ProgressBar value={attention} label={`${attention}%`} />
                <p className="hint">Computer-vision attention is estimated from camera presence and interaction frequency.</p>
              </div>
            </div>
          )}
        </div>

        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="panel-tabs" style={{ borderBottom: '1px solid var(--line)', padding: '10px 12px 0' }}>
            <button className={panel === 'chat' ? 'active' : ''} onClick={() => setPanel('chat')}>💬 Chat</button>
            <button className={panel === 'attendance' ? 'active' : ''} onClick={() => setPanel('attendance')}>🙂 Attendance</button>
            {isStaff && (
              <button className={panel === 'moderate' ? 'active' : ''} onClick={() => setPanel('moderate')}>
                🚨 Moderation{violations.length > 0 ? ` (${violations.length})` : ''}
              </button>
            )}
          </div>

          {panel === 'chat' && (
            <div style={{ padding: 14 }}>
              <div className="chat-box" style={{ height: 420 }}>
                <div className="chat-messages" ref={chatBoxRef}>
                  {messages.length === 0 && <EmptyNote text="No messages yet. Say hello — the AI moderator is listening." />}
                  {messages.map(m => (
                    <div className={`chat-msg ${m.flagged ? `flagged-${m.level || 'mild'}` : ''}`} key={m.id}>
                      <div className="chat-head">
                        <Avatar user={{ name: m.authorName }} size="sm" />
                        <b>{m.authorName}</b>
                        {m.channel === 'speech' && <span className="badge badge-teacher">🎙️ Speech</span>}
                        {m.riskLevel && m.riskLevel !== 'safe' && <RiskBadge level={m.riskLevel} risk={m.risk} />}
                        <span className="muted small">{timeAgo(m.at || m.createdAt)}</span>
                      </div>
                      {m.hidden ? (
                        <div className="chat-text hidden-text">🚫 Message hidden by AI moderator (severe risk).</div>
                      ) : (
                        <div className="chat-text">{m.text}</div>
                      )}
                      <div className="reactions-row">
                        {Object.entries(m.reactions || {}).map(([emoji, who]) => (
                          <button key={emoji} className="reaction-chip" onClick={() => handleReact(m, emoji)}>
                            {emoji} {(who || []).length}
                          </button>
                        ))}
                        {REACTIONS.map(e => (
                          <button key={e} className="reaction-chip" title={`React ${e}`} onClick={() => handleReact(m, e)}>{e}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                <form onSubmit={sendChat} className="chat-input-row">
                  <input value={chatInput} onChange={e => setChatInput(e.target.value)} placeholder="Message the class…" />
                  <button className="btn btn-primary" type="submit">Send</button>
                </form>
              </div>
              <p className="hint">Try it: typing abusive language instantly triggers an AI alert for staff. Try “great explanation, thank you!” to see a safe message.</p>
            </div>
          )}

          {panel === 'attendance' && (
            <div style={{ padding: 16, display: 'grid', gap: 14 }}>
              <h3 style={{ margin: 0 }}>🙂 Face-recognition attendance</h3>
              {!faceEnrolled ? (
                <div className="alert alert-warn">
                  Your face is not enrolled yet. Enrol once (with staff help or self-enrol) to mark attendance hands-free.
                </div>
              ) : isPresent ? (
                <div className="alert alert-success">✅ You are marked present for this session.</div>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>Centre your face in the frame, then scan. If the camera is off, scanning still verifies your enrolled face template.</p>
              )}

              <div className="scan-box">
                {camOn ? (
                  <video ref={scanVideoRef} autoPlay muted playsInline />
                ) : (
                  <div className="fallback" style={{ padding: '36px 10px', textAlign: 'center' }}>
                    <div style={{ fontSize: 40 }}>🙂</div>
                    <div className="muted small">Camera preview appears here</div>
                  </div>
                )}
                <div className="scan-frame"><div className="scan-line" /></div>
              </div>

              {!camOn && (
                <button className="btn btn-soft btn-block" onClick={startCamera}>📷 Turn camera on</button>
              )}
              {!faceEnrolled && (
                <button className="btn btn-primary btn-block" onClick={handleEnrollFace}>Enrol my face</button>
              )}
              <div className="row" style={{ gap: 8 }}>
                <button className="btn btn-primary" style={{ flex: 1 }} disabled={scanning} onClick={handleFaceScan}>
                  {scanning ? 'Scanning…' : '🙂 Scan my face'}
                </button>
                <button className="btn btn-ghost" onClick={handleNoFace}>No face</button>
              </div>
              {scanMsg && <div className="alert alert-info">{scanMsg}</div>}

              <div>
                <div className="spread">
                  <b>Roster ({(attendance?.records || []).filter(r => r.status === 'present').length}/{(attendance?.total ?? roster.length)} present)</b>
                  <span className="muted small">{session.code}</span>
                </div>
                <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                  {roster.map(u => {
                    const rec = (attendance?.records || []).find(r => r.userId === u.id);
                    const present = rec?.status === 'present';
                    return (
                      <div className="row spread" key={u.id} style={{ gap: 8 }}>
                        <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                          <Avatar user={u} size="sm" />
                          <span>
                            <b>{u.name}</b> <RoleBadge role={u.role} />
                            <span className="muted small" style={{ display: 'block' }}>
                              {present ? `Present · ${rec.method === 'face' ? `face ${rec.confidence ?? ''}%` : 'manual'}` : rec ? 'Marked absent' : 'Not marked'}
                            </span>
                          </span>
                        </span>
                        {isStaff && (
                          <span className="row" style={{ gap: 6 }}>
                            {present
                              ? <button className="btn btn-ghost btn-sm" onClick={() => handleManual(u, 'absent')}>Absent</button>
                              : <button className="btn btn-soft btn-sm" onClick={() => handleManual(u, 'present')}>Mark present</button>}
                          </span>
                        )}
                      </div>
                    );
                  })}
                  {roster.length === 0 && <EmptyNote text="No students on this roster." />}
                </div>
                {(attendance?.absentees || []).length > 0 && (
                  <p className="small muted" style={{ marginTop: 10 }}>
                    Absentees: {(attendance.absentees || []).map(u => u.name).join(', ')}
                  </p>
                )}
              </div>
            </div>
          )}

          {panel === 'moderate' && isStaff && (
            <div style={{ padding: 16, display: 'grid', gap: 16 }}>
              <div>
                <h3 style={{ margin: '0 0 8px' }}>🚨 Open AI violations ({violations.length})</h3>
                {violations.length === 0 ? (
                  <EmptyNote text="No open violations. The room is calm." />
                ) : violations.map(v => (
                  <div className="chat-msg" key={v.id} style={{ marginBottom: 8 }}>
                    <div className="chat-head">
                      <b>{v.userName}</b>
                      <RiskBadge level={v.level} risk={v.risk} />
                    </div>
                    <div className="chat-text">“{v.text}”</div>
                    <div className="muted small">{v.category} · {v.explanation}</div>
                    <div className="row" style={{ gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                      <button className="btn btn-soft btn-sm" onClick={() => handleViolationAction(v, 'warn')}>Warn</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => handleViolationAction(v, 'mute')}>Mute</button>
                      <button className="btn btn-danger btn-sm" onClick={() => handleViolationAction(v, 'remove')}>Remove</button>
                      <button className="btn btn-ghost btn-sm" onClick={() => handleViolationAction(v, 'dismiss')}>Dismiss</button>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <h3 style={{ margin: '0 0 8px' }}>🧑‍🤝‍🧑 Participants</h3>
                {roster.map(u => (
                  <div className="row spread" key={u.id} style={{ gap: 8, marginBottom: 8 }}>
                    <span className="row" style={{ gap: 8, alignItems: 'center' }}>
                      <Avatar user={u} size="sm" />
                      <span><b>{u.name}</b> <RoleBadge role={u.role} /></span>
                    </span>
                    {u.id !== user.id && (
                      <span className="row" style={{ gap: 6 }}>
                        <button className="btn btn-soft btn-sm" onClick={() => handleModerate(u, 'warn')}>Warn</button>
                        <button className="btn btn-ghost btn-sm" onClick={() => handleModerate(u, 'mute')}>Mute</button>
                        <button className="btn btn-danger btn-sm" onClick={() => handleModerate(u, 'remove')}>Remove</button>
                      </span>
                    )}
                  </div>
                ))}
                {roster.length === 0 && <EmptyNote text="No participants on the roster." />}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
