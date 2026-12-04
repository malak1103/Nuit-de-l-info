import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const spots = [
  { id: "cote-sauvage", name: "Wild Coast", city: "La Tremblade" },
  { id: "biarritz-grande-plage", name: "Grande Plage", city: "Biarritz" },
  { id: "lacanau-ocean", name: "Lacanau Ocean", city: "Lacanau" },
];
const types = { dechet: "Plastic & Floating Debris", chimique: "Chemical Pollution", bacteriologique: "Bacterial Alert", autre: "Other Observation" };
const states = { nouveau: "Urgent", en_cours: "Pending", traite: "Verified", rejete: "Rejected" };
const stateTone = { nouveau: "urgent", en_cours: "pending", traite: "verified", rejete: "muted" };
const spotName = (id) => spots.find((spot) => spot.id === id)?.name ?? id;

function Icon({ name }) {
  const paths = {
    grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
    pin: <><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/></>,
    report: <><path d="M5 3h10l4 4v14H5z"/><path d="M14 3v5h5M8 13h8M8 17h8"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.6.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.6-.9l-1.7.7-1.4-2.4 1.4-1.1A8 8 0 0 1 7 13l-1.8-.4v-2.8L7 9.4a8 8 0 0 1 .5-1.7L6.4 6.3 7.8 4l1.7.7a8 8 0 0 1 1.6-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.6.9l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1 .5 1.7l1.8.4v2.8l-1.8.4a8 8 0 0 1-.3 2.2Z"/></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M12 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7"/></>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
  };
  return <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] ?? paths.grid}</svg>;
}

function App() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [activeNav, setActiveNav] = useState("Reports");
  const [dialog, setDialog] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function loadReports() {
    try {
      const response = await fetch("/api/pollution");
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to load reports.");
      setReports(result.data);
      setError("");
    } catch (e) {
      setError(`${e.message} Check that the backend is running.`);
    } finally { setLoading(false); }
  }
  useEffect(() => { loadReports(); const timer = setInterval(loadReports, 12000); return () => clearInterval(timer); }, []);

  const visible = useMemo(() => reports.filter((report) => {
    const text = `${report.id} ${spotName(report.spotId)} ${report.city ?? ""} ${types[report.type]} ${report.description}`.toLowerCase();
    return text.includes(query.toLowerCase()) && (statusFilter === "all" || report.status === statusFilter);
  }), [reports, query, statusFilter]);
  const urgent = reports.filter((report) => report.status === "nouveau").length;
  const completed = reports.filter((report) => report.status === "traite").length;

  async function updateStatus(report, status) {
    try {
      const response = await fetch(`/api/pollution/${report.id}/status`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to update status.");
      setReports((items) => items.map((item) => item.id === report.id ? result.data : item));
      setNotice("Report status updated.");
    } catch (e) { setError(e.message); }
  }

  async function deleteReport(report) {
    try {
      const response = await fetch(`/api/pollution/${report.id}`, { method: "DELETE" });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to delete report.");
      setReports((items) => items.filter((item) => item.id !== report.id));
      setNotice("Report deleted.");
    } catch (e) { setError(e.message); }
  }

  async function createReport(event) {
    event.preventDefault(); setBusy(true);
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    const selected = spots.find((spot) => spot.id === payload.spotId);
    payload.city = selected?.city ?? "";
    try {
      const response = await fetch("/api/pollution", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const result = await response.json();
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to create report.");
      setReports((items) => [result.data, ...items]); setDialog(false); setNotice("Report added to the dashboard.");
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#dashboard" aria-label="WaveGuard home"><span className="brand-mark">w.</span><span className="brand-name">WAVEGUARD<small>COASTAL WATCH</small></span></a>
      <div className="sidebar-line" />
      <div className="profile"><span className="profile-avatar">🌊</span><span><strong>Yasmine Roukas</strong><small>Administrator</small></span><span className="online-dot" /></div>
      <nav className="nav" aria-label="Main navigation">
        {[ ["Dashboard", "grid"], ["Spots", "pin"], ["Reports", "report"], ["Users", "users"], ["Settings", "settings"] ].map(([label, icon]) => <button key={label} className={`nav-link ${activeNav === label ? "active" : ""}`} onClick={() => setActiveNav(label)}><Icon name={icon}/><span>{label}</span>{label === "Reports" && reports.length > 0 && <span className="nav-count">{reports.length}</span>}</button>)}
      </nav>
      <div className="sidebar-bottom"><button className="nav-link logout" onClick={() => setNotice("Administrator session is active.")}><Icon name="logout"/><span>Logout</span></button><div className="sidebar-note"><span className="online-dot"/> Database connected</div></div>
    </aside>

    <main className="main-content">
      <header className="topbar"><div className="breadcrumbs">WaveGuard <span>/</span> <strong>{activeNav}</strong></div><div className="top-actions"><label className="search-box"><Icon name="search"/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="You can search here for anything ..." aria-label="Search reports"/><kbd>⌘ K</kbd></label><button className="round-button" aria-label="Notifications" onClick={() => setNotice(`${urgent} new report(s) need review.`)}><Icon name="bell"/>{urgent > 0 && <i/>}</button><button className="round-button" aria-label="Messages" onClick={() => setNotice("No new messages.")}><Icon name="mail"/></button></div></header>

      <section className="hero-banner"><div className="hero-copy"><h1>Pollution &amp; Incident Reports 📋</h1><p>Welcome to the Reports center. Here, you can review community pollution alerts, verify health symptoms, and export data for environmental analysis.</p></div><div className="hero-scene" role="img" aria-label="Kitesurfer riding a wave" /></section>

      <section className="table-card" id="reports"><div className="table-heading"><div className="table-tools"><label className="filter-select"><span>Status</span><select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}><option value="all">All</option>{Object.entries(states).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label><button className="primary-button" onClick={() => setDialog(true)}><Icon name="plus"/> Add report</button></div></div>
        {error && <div className="error-banner" role="alert"><span>{error}</span><button onClick={loadReports}>Retry</button></div>}
        {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Close">×</button></div>}
        <div className="table-wrap"><table><thead><tr><th>Report ID</th><th>Spot &amp; City</th><th>Waterman</th><th>Issue Type</th><th>Duration</th><th>Status</th><th>Details</th></tr></thead>{visible.length > 0 && <tbody>
          {visible.map((report) => <tr key={report.id}><td><span className="report-id">#{report.id.slice(0, 7).toUpperCase()}</span></td><td><strong className="spot-name">{spotName(report.spotId)}</strong><small className="cell-sub">{report.city || report.spotId}</small></td><td className="waterman">Community</td><td><span className="incident-type"><span className="incident-mark">●</span>{types[report.type] || report.type}</span></td><td className="duration">{Math.max(0, Math.floor((Date.now() - new Date(report.createdAt).getTime()) / 60000))} min</td><td><span className={`status-pill ${stateTone[report.status]}`}><i/>{states[report.status] || report.status}</span></td><td><div className="row-actions"><button className="action-delete" onClick={() => deleteReport(report)} title="Delete report">Delete</button><button className="action-confirm" onClick={() => updateStatus(report, report.status === "nouveau" ? "en_cours" : "traite")} title={report.status === "nouveau" ? "Confirm report" : "Mark as verified"}>Confirm</button></div></td></tr>)}
        </tbody>}</table>{(loading || visible.length === 0) && <div className="empty-report-state"><span className="empty-illustration" aria-hidden="true"><svg viewBox="0 0 180 150" role="img"><text x="128" y="23" className="zzz">Z z z</text><ellipse cx="89" cy="112" rx="57" ry="21" fill="#182e83"/><path d="M43 69C42 37 63 30 81 37c17-17 42-7 45 14 17 6 25 25 17 46-7 17-28 24-54 21-28-2-48-18-46-49Z" fill="#56518f" stroke="#282878" stroke-width="3"/><path d="M61 79c0-22 12-32 31-31 22 1 36 14 37 35 1 17-14 27-35 26-21 0-33-11-33-30Z" fill="#fff"/><path d="M69 79q5 7 11 0m24 0q5 7 11 0" fill="none" stroke="#302c72" stroke-width="3" stroke-linecap="round"/><path d="m91 83 9 4-9 4z" fill="#f1b622"/><path d="M53 109c10 5 64 6 80 0l11 12c-16 13-84 13-102 0z" fill="#1289e9" stroke="#0866bc" stroke-width="3"/><path d="M68 113v12m17-11v13m18-13v13m18-14v12" stroke="#55bdff" stroke-width="4"/><path d="M52 119q-10 10-16 1m111-2q8 8 13-1" fill="none" stroke="#f2bd2f" stroke-width="6" stroke-linecap="round"/></svg></span><strong>{loading ? "Loading reports…" : error ? "Unable to load reports" : reports.length ? "No matching reports" : "No Report at this time"}</strong><p>{loading ? "Fetching the latest coastal reports." : error ? "Check the connection and try again." : reports.length ? "Try adjusting your search or filters." : "Everything looks clean out there! Any new pollution alerts or surfer observations will appear right here as soon as they are submitted."}</p></div>}</div>
        {reports.length > 0 && <div className="table-footer"><span>Showing <strong>{visible.length}</strong> of <strong>{reports.length}</strong> reports</span><span><i className="online-dot"/> Auto-updating</span></div>}
      </section>
      {reports.length > 0 && <footer className="page-footer"><span>WAVEGUARD <b>·</b> COASTAL WATCH.</span><span>COMMUNITY REPORTS COMPLEMENT OFFICIAL WATER QUALITY TESTING.</span></footer>}
    </main>

    {dialog && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setDialog(false); }}><form className="modal" onSubmit={createReport}><button className="modal-close" type="button" onClick={() => setDialog(false)}>×</button><span className="eyebrow">NEW OBSERVATION</span><h2>Add a report</h2><p>Your report will be saved to the WaveGuard database.</p><label>Spot<select name="spotId" required>{spots.map((spot) => <option key={spot.id} value={spot.id}>{spot.name} — {spot.city}</option>)}</select></label><label>Incident type<select name="type" required>{Object.entries(types).map(([key, value]) => <option key={key} value={key}>{value}</option>)}</select></label><label>Description<textarea name="description" maxLength="2000" required rows="4" placeholder="Describe what you observed…"/></label><button className="primary-button modal-submit" disabled={busy}>{busy ? "Saving…" : "Submit report"}</button></form></div>}
  </div>;
}

createRoot(document.getElementById("root")).render(<App/>);
