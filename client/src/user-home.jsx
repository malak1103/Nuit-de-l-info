import React, { useEffect, useMemo, useState } from "react";
import { API_URL } from "./api.js";
import "./user-home.css";

async function userRequest(path, auth, { method = "GET", body } = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        ...(body ? { "Content-Type": "application/json" } : {})
      },
      ...(body ? { body: JSON.stringify(body) } : {})
    });
  } catch {
    throw new Error("Impossible de joindre le serveur. Vérifie que le backend est démarré.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "Une erreur est survenue.");
  return payload;
}

const testimonials = [
  { color: "aqua", name: "Yasmine Roukas", textColor: "light" },
  { color: "gold", name: "Lucas Martin", textColor: "dark" },
  { color: "aqua", name: "Inès Bernard", textColor: "light" },
  { color: "gold", name: "Adam Moreau", textColor: "dark" },
  { color: "aqua", name: "Chloé Laurent", textColor: "light" },
  { color: "gold", name: "Noah Benali", textColor: "dark" }
];

function scrollToSection(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function formatElapsed(startedAt, now) {
  const total = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const hours = String(Math.floor(total / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const seconds = String(total % 60).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function formatSessionDuration(durationSeconds) {
  const totalMinutes = Math.max(0, Math.floor((durationSeconds || 0) / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return hours ? `${hours} h ${minutes} min` : `${totalMinutes} min`;
}

export default function UserHome({ auth, onNavigate }) {
  const [spots, setSpots] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [activeSession, setActiveSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [showSpots, setShowSpots] = useState(false);
  const [showSessionStart, setShowSessionStart] = useState(false);
  const [selectedSpot, setSelectedSpot] = useState("");
  const [spotQuery, setSpotQuery] = useState("");
  const [sessionBusy, setSessionBusy] = useState(false);
  const [sessionMessage, setSessionMessage] = useState("");
  const [now, setNow] = useState(Date.now());
  const [report, setReport] = useState({ spot: "", category: "Clean Spot", description: "" });
  const [reportMessage, setReportMessage] = useState("");
  const [reportError, setReportError] = useState("");
  const [reports, setReports] = useState([]);
  const [reportBusy, setReportBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [spotResult, sessionResult, reportResult] = await Promise.allSettled([
          fetch(`${API_URL}/spots`).then(async (response) => {
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) throw new Error(payload.message || "Chargement des spots impossible.");
            return payload;
          }),
          userRequest("/sessions", auth),
          userRequest("/reports", auth)
        ]);
        if (cancelled) return;
        if (spotResult.status === "fulfilled") setSpots(spotResult.value.spots || []);
        if (sessionResult.status === "fulfilled") {
          const loadedSessions = sessionResult.value.sessions || [];
          setSessions(loadedSessions);
          setActiveSession(loadedSessions.find((session) => !session.endedAt) || null);
        }
        if (reportResult.status === "fulfilled") setReports(reportResult.value.reports || []);
        const requiredError = [spotResult, sessionResult].find((result) => result.status === "rejected");
        if (requiredError) setLoadError(requiredError.reason.message);
        if (reportResult.status === "rejected") setReportError(reportResult.reason.message);
      } catch (error) {
        if (!cancelled) setLoadError(error.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [auth]);

  useEffect(() => {
    if (!activeSession) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [activeSession]);

  const filteredSpots = useMemo(() => {
    const query = spotQuery.trim().toLocaleLowerCase();
    if (!query) return spots;
    return spots.filter((spot) => `${spot.name} ${spot.city}`.toLocaleLowerCase().includes(query));
  }, [spots, spotQuery]);

  async function startSession(event) {
    event.preventDefault();
    if (!selectedSpot) return;
    setSessionBusy(true);
    setSessionMessage("");
    try {
      const payload = await userRequest("/sessions", auth, { method: "POST", body: { spotId: selectedSpot } });
      setActiveSession(payload.session);
      setSessions((current) => [payload.session, ...current.filter((session) => session.id !== payload.session.id)]);
      setShowSessionStart(false);
      setSessionMessage("Session démarrée. Bonne session !");
      setNow(Date.now());
    } catch (error) {
      setSessionMessage(error.message);
    } finally {
      setSessionBusy(false);
    }
  }

  async function stopSession() {
    if (!activeSession) return;
    setSessionBusy(true);
    setSessionMessage("");
    try {
      const payload = await userRequest(`/sessions/${activeSession.id}/finish`, auth, { method: "POST", body: {} });
      const minutes = payload.session?.durationMinutes ?? 0;
      setSessions((current) => current.map((session) => session.id === payload.session.id ? payload.session : session));
      setActiveSession(null);
      setSessionMessage(`Session terminée — ${minutes} min enregistrées.`);
      window.setTimeout(() => scrollToSection("sessions"), 80);
    } catch (error) {
      setSessionMessage(error.message);
    } finally {
      setSessionBusy(false);
    }
  }

  async function logout() {
    try { await userRequest("/auth/logout", auth, { method: "POST", body: {} }); } catch { /* local logout still works if the server is offline */ }
    localStorage.removeItem("waveguard-auth");
    sessionStorage.removeItem("waveguard-auth");
    onNavigate("signin");
  }

  async function submitReport(event) {
    event.preventDefault();
    setReportBusy(true);
    setReportError("");
    setReportMessage("");
    try {
      const payload = await userRequest("/reports", auth, { method: "POST", body: report });
      setReports((current) => [payload.report, ...current]);
      setReport({ spot: "", category: "Clean Spot", description: "" });
      setReportMessage("Report saved. The coastal team can now review it.");
    } catch (error) {
      setReportError(error.message);
    } finally {
      setReportBusy(false);
    }
  }

  return (
    <main className="user-page">
      <header className="user-nav">
        <button className="user-brand" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="WaveGuard, accueil">
          <img src="/images/admin-avatar.png" alt="" />
          <span>WaveGuard</span>
        </button>
        <nav className="user-nav-links" aria-label="Navigation principale">
          <button onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>Home</button>
          <button onClick={() => setShowSpots(true)}>Spots</button>
          <button onClick={() => scrollToSection("reports")}>Reports</button>
          <button onClick={() => scrollToSection("feedback")}>Feedback</button>
        </nav>
        <div className="user-nav-actions">
          <button className="contact-button" onClick={() => scrollToSection("footer")}>Contact</button>
          <button className="logout-button" onClick={logout}>LogOut</button>
        </div>
      </header>

      <section className="user-hero" aria-labelledby="user-hero-title">
        <div className="user-hero-copy">
          <p className="hero-kicker">Every session counts for cleaner oceans</p>
          <h1 id="user-hero-title">WaveGuard</h1>
          <p className="hero-description">Check live surf forecasts, log your sessions, and help Surfrider monitor coastal water quality year-round. Together, every wave you ride turns into real data to keep our beaches clean and safe.</p>
          <div className="hero-actions">
            <button className="start-session-button" onClick={() => activeSession ? stopSession() : setShowSessionStart(true)} disabled={sessionBusy}>
              {activeSession ? "Stop Session" : "Start Session"}
            </button>
            <button className="choose-spot-button" onClick={() => setShowSpots(true)}>Choose a Spot</button>
          </div>
          {activeSession && <div className="live-session-chip"><span className="live-dot" /> {activeSession.spot} · {formatElapsed(activeSession.startedAt, now)}</div>}
          {loadError && <p className="home-status home-status-error" role="alert">{loadError}</p>}
          {sessionMessage && <p className="home-status" role="status">{sessionMessage}</p>}
        </div>
        <svg className="hero-wave" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 18 C92 4 136 10 212 36 C303 67 365 105 455 79 C548 52 605 17 692 14 C793 10 843 50 936 73 C1033 97 1114 94 1192 71 C1284 45 1350 16 1440 31 L1440 120 L0 120 Z" />
        </svg>
      </section>

      <section className="session-history-section" id="sessions" aria-labelledby="sessions-title">
        <div className="session-history-heading">
          <div><p className="section-eyebrow">Your activity</p><h2 id="sessions-title">Surf session history</h2></div>
          <span>{sessions.length} {sessions.length === 1 ? "session" : "sessions"}</span>
        </div>
        {loading ? <p className="session-history-empty">Loading your sessions…</p> : sessions.length === 0 ? (
          <p className="session-history-empty">Your completed sessions will appear here after you stop your first session.</p>
        ) : (
          <div className="session-history-list">
            {sessions.map((session) => {
              const isActive = !session.endedAt;
              return <article className={`session-history-card ${isActive ? "session-history-active" : ""}`} key={session.id}>
                <span className="session-history-icon" aria-hidden="true">〰</span>
                <div className="session-history-info"><strong>{session.spot}</strong><span>{session.city}</span><small>{new Date(session.startedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}</small></div>
                <div className="session-history-duration"><strong>{isActive ? formatElapsed(session.startedAt, now) : formatSessionDuration(session.durationSeconds)}</strong><span>{isActive ? "In progress" : "Duration"}</span></div>
              </article>;
            })}
          </div>
        )}
      </section>

      <section className="report-section" id="reports" aria-labelledby="reports-title">
        <div className="section-heading">
          <p className="section-eyebrow">Reports</p>
          <h2 id="reports-title">See it. Report it. Protect it!</h2>
          <span className="heading-underline" />
          <p className="section-description">Noticed floating waste, murky water, or a chemical smell on the beach? Submit a report for the coastal team to review and help track water quality year-round.</p>
        </div>
        <div className="report-content">
          <form className="report-form" onSubmit={submitReport}>
            <label>Spot’s Location
              <input value={report.spot} onChange={(event) => setReport({ ...report, spot: event.target.value })} placeholder="Example: COCO Beach" required />
            </label>
            <label>Category
              <select value={report.category} onChange={(event) => setReport({ ...report, category: event.target.value })}>
                <option>Clean Spot</option><option>Pollution</option><option>Water quality</option><option>Other</option>
              </select>
            </label>
            <label>Description
              <textarea value={report.description} onChange={(event) => setReport({ ...report, description: event.target.value })} placeholder="Describe what you noticed (10 to 2000 characters)" rows="3" minLength={10} maxLength={2000} required />
            </label>
            <button type="submit" disabled={reportBusy}>{reportBusy ? "Saving…" : "Report A Spot"}</button>
            {(reportError || reportMessage) && <p className="report-note" role={reportError ? "alert" : "status"}>{reportError || reportMessage}</p>}
          </form>
          <div className="report-photo-frame"><img src="/images/user-report-photo.png" alt="Surfeurs réunis sur une plage" /></div>
        </div>
        <div className="report-history">
          <h3>Your recent reports</h3>
          {reports.length === 0 ? <p>No reports submitted yet.</p> : <ul>
            {reports.slice(0, 5).map((item) => <li key={item.id}>
              <div><strong>{item.spot}</strong><span>{item.category} · {new Date(item.createdAt).toLocaleDateString()}</span><p>{item.description}</p></div>
              <span className={`report-status report-status-${item.status}`}>{item.status}</span>
            </li>)}
          </ul>}
        </div>
        <svg className="report-wave" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 74 C110 86 165 83 255 68 C360 50 411 8 520 8 C634 7 692 45 786 69 C884 93 975 102 1068 85 C1172 65 1240 40 1310 38 C1368 36 1407 48 1440 58 L1440 120 L0 120 Z" />
        </svg>
      </section>

      <section className="feedback-section" id="feedback" aria-labelledby="feedback-title">
        <div className="section-heading feedback-heading">
          <p className="section-eyebrow">Feedback</p>
          <h2 id="feedback-title">Hear From Tech Lovers Like You</h2>
          <p className="section-description">We value your feedback. See what our customers say or share your own experience — <a href="#feedback" onClick={(event) => { event.preventDefault(); scrollToSection("feedback"); }}>click here</a> to leave a review</p>
        </div>
        <div className="testimonial-grid">
          {testimonials.map((item, index) => (
            <article className={`testimonial-card ${item.color}`} key={index}>
              <div className="testimonial-author">
                <span className="testimonial-avatar" aria-hidden="true">✧</span>
                <span className={item.textColor}>{item.name}</span>
              </div>
              <p className={item.textColor}>Super fast to use right after getting out of the water. Checking the spot’s water quality color before paddling out has become part of my daily routine</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="user-footer" id="footer">
        <div className="footer-columns">
          <section><h2>WaveGuard</h2><p>Plan your next surf session with live spot conditions, check real-time water quality alerts, and report ocean pollution in seconds. Join the community of watermen helping Surfrider protect our coastline all year long.</p></section>
          <section><h2>Discover More</h2><button onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>• &nbsp;Home Page</button><button onClick={() => scrollToSection("reports")}>• &nbsp;Report</button><button onClick={() => scrollToSection("feedback")}>• &nbsp;Feedback</button></section>
          <section><h2>Start A Session</h2><p><button className="footer-link" onClick={() => { window.scrollTo({ top: 0, behavior: "smooth" }); setShowSessionStart(true); }}>Start your session</button> timer now to automatically track your time in the water and log spot conditions once you’re back on the beach.</p></section>
        </div>
        <div className="footer-bottom">
          <span>All rights are reserved @ WaveGuard Site</span>
          <span>Designed By Roukas Yasmine</span>
          <div className="social-links" aria-label="Réseaux sociaux">
            <span className="social-icon youtube-icon" aria-label="YouTube">
              <svg viewBox="0 0 48 48" role="img" aria-hidden="true"><rect x="2" y="8" width="44" height="32" rx="9" fill="#ff0000"/><path d="m20 16 13 8-13 8z" fill="#fff"/></svg>
            </span>
            <span className="social-icon whatsapp-icon" aria-label="WhatsApp">
              <svg viewBox="0 0 48 48" role="img" aria-hidden="true"><path d="M24 4.5a19 19 0 0 0-16.2 28.9L5.5 43l9.9-2.6A19 19 0 1 0 24 4.5Z" fill="none" stroke="#25d366" strokeWidth="3" strokeLinejoin="round"/><path d="M17.3 14.1c-.6-.7-1.1-.8-1.8-.8h-1.2c-.6 0-1.4.3-1.9 1-.6.7-2.2 2.1-2.2 5.1s2.2 6 2.5 6.4c.3.4 4.3 6.8 10.6 9.2 5.2 2 6.3 1.6 7.4 1.5 1.1-.1 3.6-1.5 4.1-2.9.5-1.4.5-2.6.4-2.9-.2-.2-.6-.4-1.2-.7l-3.9-1.9c-.5-.2-.9-.3-1.3.3-.4.6-1.5 1.9-1.9 2.3-.3.4-.7.5-1.3.2-.6-.3-2.7-1-5.1-3.1-1.9-1.6-3.1-3.6-3.4-4.2-.4-.6 0-.9.2-1.2.3-.3.6-.7.9-1 .2-.3.3-.6.5-.9.2-.4.1-.7 0-1-.1-.3-1.3-3.2-1.8-4.3-.4-.9-.9-1-1.3-1Z" fill="#25d366"/></svg>
            </span>
            <span className="social-icon facebook-icon" aria-label="Facebook">
              <svg viewBox="0 0 48 48" role="img" aria-hidden="true"><circle cx="24" cy="24" r="23" fill="#fff"/><path d="M27.3 43V26h5.7l.9-6.7h-6.6V15c0-1.9.5-3.2 3.3-3.2h3.5V5.8c-.6-.1-2.8-.3-5.3-.3-5.3 0-8.9 3.2-8.9 9.1v4.7h-6V26h6v17Z" fill="#0866d8"/></svg>
            </span>
          </div>
        </div>
      </footer>

      {(showSpots || showSessionStart) && <div className="user-modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setShowSpots(false); setShowSessionStart(false); } }}>
        <section className="user-modal" role="dialog" aria-modal="true" aria-labelledby="spots-modal-title">
          <button className="user-modal-close" aria-label="Fermer" onClick={() => { setShowSpots(false); setShowSessionStart(false); }}>×</button>
          <p className="section-eyebrow">WaveGuard</p>
          <h2 id="spots-modal-title">{showSessionStart ? "Start a session" : "Choose a spot"}</h2>
          <input className="spot-search" value={spotQuery} onChange={(event) => setSpotQuery(event.target.value)} placeholder="Search by spot or city" />
          {showSessionStart && <p className="modal-hint">Select your surf spot to start the timer.</p>}
          {loading ? <p>Loading spots…</p> : filteredSpots.length === 0 ? <p>No spots found.</p> : <div className="user-spot-list">
            {filteredSpots.map((spot) => <button className={`user-spot-option ${selectedSpot === spot.id ? "selected" : ""}`} key={spot.id} onClick={() => {
              if (showSessionStart) setSelectedSpot(spot.id);
              else { setShowSpots(false); setShowSessionStart(true); setSelectedSpot(spot.id); }
            }}>
              <img src={spot.imageUrl || "/images/spot-card-ocean.png"} alt="" />
              <span><strong>{spot.name}</strong><small>{spot.city}{spot.category ? ` · ${spot.category}` : ""}</small></span>
              {!showSessionStart && <span className="spot-option-cta">Start here →</span>}
            </button>)}
          </div>}
          {showSessionStart && <button className="modal-start-button" disabled={!selectedSpot || sessionBusy} onClick={startSession}>{sessionBusy ? "Starting…" : "Start session"}</button>}
        </section>
      </div>}
    </main>
  );
}
