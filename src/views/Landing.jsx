export default function Landing({ onLogin, onRegister }) {
  return (
    <div className="landing">
      <header className="nav">
        <a className="logo" href="#" onClick={e => e.preventDefault()}>
          <span className="logo-mark">N</span> Next <span className="logo-gen">Gen</span>
        </a>
        <nav className="nav-links">
          <a href="#features">Features</a>
          <a href="#how">How it works</a>
          <button className="btn btn-ghost btn-sm" onClick={onLogin}>Sign in</button>
          <button className="btn btn-primary btn-sm" onClick={onRegister}>Get started</button>
        </nav>
      </header>

      <section className="hero">
        <span className="eyebrow">AI-Powered Virtual Classroom</span>
        <h1>A safer, smarter classroom for <em>every</em> online lesson</h1>
        <p>
          NextGen combines Real-Time Communication with Artificial Intelligence, Natural Language Processing and Computer Vision —
          secure admin-authorised access, instant abuse detection, face-recognition attendance, and rich engagement analytics after every session.
        </p>
        <div className="hero-cta">
          <button className="btn btn-primary" onClick={onRegister} style={{ padding: '13px 26px', fontSize: 15 }}>Create your account</button>
          <button className="btn btn-ghost" onClick={onLogin} style={{ padding: '13px 26px', fontSize: 15 }}>Sign in to a live class →</button>
        </div>
        <div className="hero-stats">
          <div className="stat"><b>100%</b><span>Admin-authorised access</span></div>
          <div className="stat"><b>&lt; 1s</b><span>AI moderation alerts</span></div>
          <div className="stat"><b>Auto</b><span>Face attendance &amp; absentees</span></div>
          <div className="stat"><b>Live</b><span>Engagement scoring</span></div>
        </div>
      </section>

      <section className="features" id="features">
        <h2>Everything a modern classroom needs</h2>
        <p className="sub">Built on Artificial Intelligence, NLP, Computer Vision, Cyber Security and Real-Time Communication.</p>
        <div className="feature-grid">
          <div className="feature-card">
            <div className="icon">🛡️</div>
            <h3>Secure, authorised access</h3>
            <p>Only administrator-approved users can join. Accounts stay pending until an admin approves them, and every sign-in and moderation action is written to a security audit trail.</p>
          </div>
          <div className="feature-card">
            <div className="icon">🤖</div>
            <h3>AI behaviour monitoring</h3>
            <p>NLP analyses every chat message and speech transcript in real time, scoring risk from safe to severe and instantly alerting the administrator with the exact reason.</p>
          </div>
          <div className="feature-card">
            <div className="icon">🚨</div>
            <h3>One-click moderation</h3>
            <p>From any flagged message, the host can warn, mute or remove a participant. Severe content is automatically hidden from the class while the evidence stays in the report.</p>
          </div>
          <div className="feature-card">
            <div className="icon">🙂</div>
            <h3>Face-recognition attendance</h3>
            <p>Students enrol their face once, then attendance is marked automatically by a live camera scan — with match confidence, present lists and automatic absentee detection.</p>
          </div>
          <div className="feature-card">
            <div className="icon">📊</div>
            <h3>Engagement intelligence</h3>
            <p>Facial attention, speaking time, chat activity, questions, reactions and poll answers are fused into a transparent 0–100 engagement score for every participant.</p>
          </div>
          <div className="feature-card">
            <div className="icon">📄</div>
            <h3>Post-session analytics</h3>
            <p>After each class the dashboard generates a full report — participation statistics, engagement scores, attendance, violations and moderation actions — exportable as CSV.</p>
          </div>
        </div>
      </section>

      <section className="how" id="how">
        <h2 style={{ textAlign: 'center', fontSize: 30 }}>How NextGen works</h2>
        <div className="how-grid">
          <div className="feature-card">
            <div className="step-num">1</div>
            <h3>Register &amp; get approved</h3>
            <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55, margin: 0 }}>Students and teachers create an account. An administrator reviews and approves every request before access is granted.</p>
          </div>
          <div className="feature-card">
            <div className="step-num">2</div>
            <h3>Enrol face, join class</h3>
            <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55, margin: 0 }}>Enrol your face for automatic attendance, then join your scheduled session with live video, chat, hand-raise and reactions.</p>
          </div>
          <div className="feature-card">
            <div className="step-num">3</div>
            <h3>AI watches the room</h3>
            <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55, margin: 0 }}>Speech and chat are screened continuously. Abusive language triggers an instant alert; engagement is scored live for everyone.</p>
          </div>
          <div className="feature-card">
            <div className="step-num">4</div>
            <h3>Review the analytics</h3>
            <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55, margin: 0 }}>Generate the post-session report with attendance, participation, violations and actions — ready to share or archive.</p>
          </div>
        </div>
        <div style={{ textAlign: 'center', marginTop: 36 }}>
          <button className="btn btn-primary" onClick={onRegister} style={{ padding: '13px 26px', fontSize: 15 }}>Start learning with NextGen</button>
        </div>
      </section>

      <footer className="footer">
        NextGen — AI-powered virtual classroom &amp; meeting platform · Secure access · Intelligent moderation · Face attendance · Engagement analytics
      </footer>
    </div>
  );
}
