import React, { useEffect, useMemo, useRef, useState } from "react";
import { API_URL } from "./api.js";
import "./admin.css";

async function adminRequest(auth, path, { method = "GET", body } = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        ...(body === undefined ? {} : { "Content-Type": "application/json" })
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
  } catch {
    throw new Error("Impossible de joindre le serveur. Vérifie que le backend est démarré.");
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.message || "Une erreur est survenue.");
  return payload;
}

function Icon({ name, size = 24 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.65, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  const paths = {
    dashboard: <><rect x="3.5" y="3.5" width="6" height="6" rx="1"/><rect x="14.5" y="3.5" width="6" height="6" rx="1"/><rect x="3.5" y="14.5" width="6" height="6" rx="1"/><rect x="14.5" y="14.5" width="6" height="6" rx="1"/></>,
    spots: <><path d="M4 5.5c2.8-1.6 5.4-1.6 8 0v14c-2.6-1.6-5.2-1.6-8 0z"/><path d="M20 5.5c-2.8-1.6-5.4-1.6-8 0v14c2.6-1.6 5.2-1.6 8 0z"/></>,
    reports: <><path d="m12 3 9 4.5-9 4.6-9-4.6L12 3Z"/><path d="m4 12 8 4 8-4M4 16l8 4 8-4"/></>,
    users: <><circle cx="9" cy="8" r="3.4"/><path d="M2.8 20v-1.2a6.2 6.2 0 0 1 12.4 0V20M15.5 5a3.3 3.3 0 0 1 0 6.2M18 14a5 5 0 0 1 3.2 4.7V20"/></>,
    settings: <><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 5V3m8 2V3M4 10h16M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01M16 17h.01"/></>,
    logout: <><path d="M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5"/><path d="M14 8l5 4-5 4M19 12H8"/></>,
    search: <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></>,
    mail: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></>,
    more: <><circle cx="12" cy="5" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="19" r="1" fill="currentColor"/></>,
    stats: <><path d="M6 19V11M12 19V5M18 19v-7" strokeWidth="3"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    plus: <><path d="M12 5v14M5 12h14"/></>,
    pin: <><path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.3"/></>
  };
  return <svg {...common}>{paths[name] || paths.dashboard}</svg>;
}

const navigationItems = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "spots", label: "Spots", icon: "spots" },
  { id: "reports", label: "Reports", icon: "reports" },
  { id: "users", label: "Users", icon: "users" },
  { id: "settings", label: "Settings", icon: "settings", disabled: true }
];

export default function AdminConsole({ route, auth, onNavigate }) {
  const selectedSpotId = route.startsWith("admin/spot/") ? decodeURIComponent(route.slice("admin/spot/".length)) : null;
  const activePage = selectedSpotId ? "spots" : route.replace("admin/", "");
  const [search, setSearch] = useState("");

  async function logout() {
    try { await adminRequest(auth, "/auth/logout", { method: "POST", body: {} }); }
    catch { /* The local login is cleared even when the server session has expired. */ }
    localStorage.removeItem("waveguard-auth");
    sessionStorage.removeItem("waveguard-auth");
    onNavigate("signin");
  }

  return (
    <main className="admin-stage">
      <section className={`admin-board admin-board-${activePage}`}>
        <AdminSidebar activePage={activePage} user={auth.user} onNavigate={onNavigate} onLogout={logout} />
        <header className="admin-topbar">
          <label className="admin-search">
            <Icon name="search" size={26} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="You Can search here for anything ..." aria-label="Search" />
          </label>
          <button type="button" className="admin-top-icon" aria-label="Notifications" title="Notifications"><Icon name="bell" /></button>
          <button type="button" className="admin-top-icon" aria-label="Messages" title="Messages"><Icon name="mail" /></button>
        </header>
        <div className={`admin-content admin-content-${activePage} ${selectedSpotId ? "admin-content-spot-detail" : ""}`}>
          {activePage === "dashboard" && <AdminDashboard auth={auth} search={search} />}
          {activePage === "users" && <AdminUsers auth={auth} search={search} />}
          {activePage === "spots" && <AdminSpots auth={auth} search={search} selectedSpotId={selectedSpotId} onNavigate={onNavigate} />}
          {activePage === "reports" && <AdminReportsPage auth={auth} search={search} />}
          {!new Set(["dashboard", "users", "spots", "reports"]).has(activePage) && <div className="admin-unavailable">This section will be available when its module is connected.</div>}
        </div>
      </section>
    </main>
  );
}

function AdminSidebar({ activePage, user, onNavigate, onLogout }) {
  return (
    <aside className="admin-sidebar">
      <div className="sidebar-pattern" />
      <div className="sidebar-divider" />
      <div className="admin-profile">
        <img src="/images/admin-avatar.png" alt="" />
        <div><strong>{user?.name || "Administrator"}</strong><span>Administrator</span></div>
      </div>
      <nav className="admin-nav" aria-label="Admin navigation">
        {navigationItems.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`admin-nav-item ${activePage === item.id ? "active" : ""}`}
            onClick={() => !item.disabled && onNavigate(`admin/${item.id}`)}
            disabled={item.disabled}
            title={item.disabled ? "Not available yet" : undefined}
            aria-current={activePage === item.id ? "page" : undefined}
          >
            <Icon name={item.icon} size={23} /><span>{item.label}</span>
          </button>
        ))}
        <button type="button" className="admin-nav-item admin-logout" onClick={onLogout}>
          <Icon name="logout" size={23} /><span>Logout</span>
        </button>
      </nav>
    </aside>
  );
}

function AdminBanner({ image, title, children, className = "" }) {
  return (
    <section className={`admin-banner ${className}`}>
      <img src={image} alt="" />
      <div className="admin-banner-copy"><h1>{title}</h1><p>{children}</p></div>
    </section>
  );
}

function ErrorNotice({ message, onRetry }) {
  if (!message) return null;
  return <div className="admin-error" role="alert"><span>{message}</span>{onRetry && <button type="button" onClick={onRetry}>Retry</button>}</div>;
}

function AdminDashboard({ auth, search }) {
  const [period, setPeriod] = useState("month");
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadDashboard() {
    setLoading(true);
    setError("");
    const now = new Date();
    const from = period === "month" ? new Date(now.getFullYear(), now.getMonth(), 1)
      : period === "week" ? new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000) : null;
    const params = new URLSearchParams();
    if (from) params.set("from", from.toISOString());
    if (period !== "all") params.set("to", now.toISOString());
    try {
      const payload = await adminRequest(auth, `/admin/dashboard${params.size ? `?${params}` : ""}`);
      setDashboard(payload);
    } catch (requestError) {
      setError(requestError.message);
    } finally { setLoading(false); }
  }

  useEffect(() => { loadDashboard(); }, [period, auth.accessToken]);

  const spots = (dashboard?.spots?.surfSessionsBySpot || [])
    .filter((spot) => !search || `${spot.name} ${spot.city}`.toLowerCase().includes(search.toLowerCase()))
    .slice(0, 7);
  const maxSessions = Math.max(1, ...spots.map((spot) => spot.sessionsCount));
  const statusCounts = dashboard?.spots?.safetyStatusCounts || {};
  const statusValues = [
    { key: "safe", label: "Safe", color: "#4520f7" },
    { key: "caution", label: "Caution", color: "#62c8ee" },
    { key: "dangerous", label: "Dangerous", color: "#ffc64c" },
    { key: "unknown", label: "Unknown", color: "#d8e6f3" }
  ];
  const statusTotal = statusValues.reduce((total, item) => total + (statusCounts[item.key] || 0), 0);
  let stop = 0;
  const pieStops = statusValues.map((item) => {
    const amount = statusTotal ? (statusCounts[item.key] || 0) / statusTotal * 100 : 25;
    const part = `${item.color} ${stop}% ${stop + amount}%`;
    stop += amount;
    return part;
  }).join(", ");
  const pieBackground = statusTotal ? `conic-gradient(${pieStops})` : "conic-gradient(#e7eef4 0 100%)";

  return (
    <>
      <AdminBanner image="/images/admin-banner-paddle.png" className="dashboard-banner" title={<>Welcome back, <u>Admin</u></>}>
        Monitor real-time surf activity, review pollution reports, and analyze coastal health data across all spots.
      </AdminBanner>
      <ErrorNotice message={error} onRetry={loadDashboard} />
      <section className="dashboard-metrics" aria-label="Overview">
        <MetricCard label="Sessions number" value={loading ? "…" : dashboard?.sessions?.total ?? 0} tone="teal" />
        <MetricCard label="Surfers Number" value={loading ? "…" : dashboard?.users?.totalSurfers ?? 0} tone="blue" />
        <MetricCard label="Signals" value={loading ? "…" : dashboard?.pollutionReports?.total ?? 0} tone="teal" note={`${dashboard?.pollutionReports?.new ?? 0} new`} />
      </section>
      <section className="dashboard-charts">
        <article className="dashboard-chart traffic-chart">
          <header><span>Surf Sessions</span><strong>{loading ? "…" : (dashboard?.sessions?.total ?? 0).toLocaleString()}</strong><small>Sessions by spot</small></header>
          <div className="sessions-bars" aria-label="Sessions by spot">
            {spots.length ? spots.map((spot) => (
              <div className="session-bar-column" key={spot.spotId} title={`${spot.name}: ${spot.sessionsCount} sessions`}>
                <div className="session-bar-track"><span style={{ height: `${Math.max(4, spot.sessionsCount / maxSessions * 100)}%` }} /></div>
                <span className="session-bar-label">{spot.name}</span>
              </div>
            )) : <p className="chart-empty">{loading ? "Loading sessions…" : "No sessions in this period"}</p>}
          </div>
        </article>
        <article className="dashboard-chart spots-chart">
          <header><span>Spots</span><select value={period} onChange={(event) => setPeriod(event.target.value)} aria-label="Dashboard period"><option value="month">Monthly</option><option value="week">Weekly</option><option value="all">All time</option></select></header>
          <div className="spot-status-pie" style={{ background: pieBackground }} aria-label="Spot safety status distribution" />
          <div className="spot-status-legend">
            {statusValues.map((item) => (
              <div key={item.key}><span style={{ backgroundColor: item.color }} />{item.label}<strong>{statusCounts[item.key] || 0}</strong></div>
            ))}
          </div>
          <p className="chart-caption">{statusTotal} spots with safety data</p>
        </article>
      </section>
    </>
  );
}

const reportStatuses = [
  { value: "new", label: "New" },
  { value: "reviewing", label: "Reviewing" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" }
];

function AdminReportsPage({ auth, search }) {
  const [reports, setReports] = useState([]);
  const [filter, setFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function loadReports() {
    setLoading(true);
    setError("");
    const params = new URLSearchParams({ status: filter });
    if (search.trim()) params.set("q", search.trim());
    try {
      const payload = await adminRequest(auth, `/reports/admin?${params}`);
      setReports(payload.reports || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadReports(); }, [filter, search, auth.accessToken]);

  async function updateStatus(report, status) {
    setError("");
    try {
      const payload = await adminRequest(auth, `/reports/admin/${encodeURIComponent(report.id)}`, {
        method: "PATCH", body: { status }
      });
      setReports((current) => current.map((item) => item.id === report.id ? { ...item, ...payload.report } : item));
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  return <section className="admin-reports-page">
    <header className="reports-page-heading">
      <div><h1>Coastal Reports</h1><p>Review reports submitted by the WaveGuard community.</p></div>
      <label>Status <select value={filter} onChange={(event) => setFilter(event.target.value)}>
        <option value="all">All reports</option>
        {reportStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
      </select></label>
    </header>
    <ErrorNotice message={error} onRetry={loadReports} />
    {loading ? <div className="admin-empty-state">Loading reports…</div> : reports.length === 0 ? (
      <div className="admin-empty-state">No reports match this filter.</div>
    ) : <div className="admin-report-list">{reports.map((report) => <article className="admin-report-card" key={report.id}>
      <div className="admin-report-heading"><div><span className="report-category">{report.category}</span><h2>{report.spot}</h2><p>Submitted by {report.reporter} · {new Date(report.createdAt).toLocaleString()}</p></div>
        <label>Status <select value={report.status} onChange={(event) => updateStatus(report, event.target.value)} aria-label={`Status for report at ${report.spot}`}>
          {reportStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
        </select></label>
      </div>
      <p className="admin-report-description">{report.description}</p>
    </article>)}</div>}
  </section>;
}

function MetricCard({ label, value, tone, note }) {
  return (
    <article className={`metric-card metric-${tone}`}>
      <span className="metric-icon"><Icon name="stats" size={25} /></span>
      <div><span className="metric-label">{label}</span><strong>{value}</strong>{note && <small>{note}</small>}</div>
    </article>
  );
}

function lastSessionText(value) {
  if (!value) return "—";
  const days = Math.floor((Date.now() - Date.parse(value)) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

function AdminUsers({ auth, search }) {
  const [users, setUsers] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function loadUsers() {
    setLoading(true);
    setError("");
    try {
      const payload = await adminRequest(auth, `/admin/users?status=${statusFilter}`);
      setUsers(payload.users || []);
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadUsers(); }, [statusFilter, auth.accessToken]);

  const visibleUsers = useMemo(() => users.filter((user) =>
    !search || `${user.name} ${user.email}`.toLowerCase().includes(search.toLowerCase())
  ), [users, search]);

  async function deleteUser(user) {
    if (!window.confirm(`Delete ${user.name} and their surf sessions? This action cannot be undone.`)) return;
    setError("");
    setNotice("");
    try {
      await adminRequest(auth, `/admin/users/${encodeURIComponent(user.id)}`, { method: "DELETE" });
      setUsers((current) => current.filter((entry) => entry.id !== user.id));
      setNotice(`${user.name} was deleted.`);
    } catch (requestError) { setError(requestError.message); }
  }

  return (
    <>
      <AdminBanner image="/images/admin-banner-paddle.png" className="users-banner" title={<>Welcome To the <em>Surfers Section</em></>}>
        Manage registered members, review their submitted ocean reports, and monitor community engagement across all spots.
      </AdminBanner>
      <div className="users-tools">
        <span>{loading ? "Loading members…" : `${visibleUsers.length} registered members`}</span>
        <label><span>Status</span><select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="all">All users</option><option value="active">Active</option><option value="suspended">Suspended</option></select></label>
      </div>
      <ErrorNotice message={error} onRetry={loadUsers} />
      {notice && <p className="admin-success" role="status">{notice}</p>}
      <div className="user-table-wrap">
        <table className="user-table">
          <thead><tr><th>Full Name</th><th>Email Address</th><th>Gender</th><th>Last Session</th><th>Status</th><th>Details</th></tr></thead>
          <tbody>
            {visibleUsers.map((user) => (
              <tr key={user.id}>
                <td>{user.name}</td>
                <td>{user.email}</td>
                <td>{user.gender ? user.gender.replaceAll("-", " ") : "—"}</td>
                <td>{lastSessionText(user.lastSession)}</td>
                <td><span className={`user-status ${user.status === "active" ? "status-active" : "status-suspended"}`}><i />{user.status === "active" ? "Active" : "Suspended"}</span></td>
                <td><button className="delete-user-button" type="button" onClick={() => deleteUser(user)} disabled={user.id === auth.user.id}>Delete</button></td>
              </tr>
            ))}
            {!loading && visibleUsers.length === 0 && <tr><td className="empty-table" colSpan="6">No members found.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}

async function encodeSpotImage(file) {
  if (!file.type.match(/^image\/(png|jpeg|webp)$/)) throw new Error("Choose a PNG, JPEG or WebP image.");
  const image = new Image();
  const objectUrl = URL.createObjectURL(file);
  try {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("Could not read the selected image."));
      image.src = objectUrl;
    });
    const scale = Math.min(1, 1000 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.78));
    if (!blob) throw new Error("Could not prepare the selected image.");
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error("Could not prepare the selected image."));
      reader.readAsDataURL(blob);
    });
  } finally { URL.revokeObjectURL(objectUrl); }
}

function SpotEditor({ spot, onClose, onSave, saving, error }) {
  const [name, setName] = useState(spot?.name || "");
  const [category, setCategory] = useState(spot?.category || "Beach break");
  const [city, setCity] = useState(spot?.city || "");
  const [description, setDescription] = useState(spot?.description || "");
  const [latitude, setLatitude] = useState(spot?.latitude ?? "");
  const [longitude, setLongitude] = useState(spot?.longitude ?? "");
  const [imageUrl, setImageUrl] = useState(spot?.imageUrl || "");
  const [imageError, setImageError] = useState("");
  const fileInput = useRef(null);

  async function selectImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await encodeSpotImage(file);
      if (dataUrl.length > 1_500_000) throw new Error("The image is too large. Choose a smaller file.");
      setImageUrl(dataUrl);
      setImageError("");
    } catch (imageFailure) { setImageError(imageFailure.message); }
  }

  function submit(event) {
    event.preventDefault();
    const hasCoordinates = latitude !== "" || longitude !== "";
    onSave({
      name, city, description, category, imageUrl,
      ...(hasCoordinates ? { latitude: Number(latitude), longitude: Number(longitude) } : {})
    });
  }

  return (
    <div className="spot-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="spot-modal" role="dialog" aria-modal="true" aria-labelledby="spot-modal-title">
        <button className="spot-modal-close" type="button" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        <h2 id="spot-modal-title">{spot ? "Modify a spot" : "Add a spot"}</h2>
        <form className="spot-editor-form" onSubmit={submit}>
          <div className="spot-editor-fields">
            <label className="spot-editor-field wide"><span>Spot’s Name</span><input value={name} onChange={(e) => setName(e.target.value)} required minLength="2" maxLength="100" /></label>
            <label className="spot-editor-field"><span>Category</span><select value={category} onChange={(e) => setCategory(e.target.value)}><option>Beach break</option><option>Point break</option><option>Reef break</option><option>Other</option></select></label>
            <label className="spot-editor-field"><span>Location</span><input value={city} onChange={(e) => setCity(e.target.value)} placeholder="City" required minLength="2" maxLength="100" /></label>
            <label className="spot-editor-field wide"><span>Details</span><textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength="500" rows="3" /></label>
            <details className="spot-coordinate-details wide"><summary>Weather coordinates (optional)</summary><div><label className="spot-editor-field"><span>Latitude</span><input type="number" step="any" min="-90" max="90" value={latitude} onChange={(e) => setLatitude(e.target.value)} /></label><label className="spot-editor-field"><span>Longitude</span><input type="number" step="any" min="-180" max="180" value={longitude} onChange={(e) => setLongitude(e.target.value)} /></label></div></details>
          </div>
          <div className="spot-image-upload">
            <img src={imageUrl || "/images/spots-banner-kitesurf.png"} alt="Spot preview" />
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/webp" onChange={selectImage} hidden />
            <button type="button" className="spot-upload-button" onClick={() => fileInput.current?.click()}>{imageUrl ? "Change picture" : "Add a pic +"}</button>
            {imageError && <p role="alert">{imageError}</p>}
          </div>
          <ErrorNotice message={error} />
          <button className="spot-save-button" type="submit" disabled={saving}>{saving ? "Saving…" : spot ? "Save changes" : "Add a Spot"}</button>
        </form>
      </section>
    </div>
  );
}

function AdminSpots({ auth, search, selectedSpotId, onNavigate }) {
  const [spots, setSpots] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [modalSpot, setModalSpot] = useState(undefined);
  const [saving, setSaving] = useState(false);
  const [modalError, setModalError] = useState("");
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [openMenuId, setOpenMenuId] = useState(null);

  async function loadSpots() {
    setLoading(true);
    setError("");
    try {
      const payload = await adminRequest(auth, "/spots");
      setSpots(payload.spots || []);
    } catch (requestError) { setError(requestError.message); }
    finally { setLoading(false); }
  }

  useEffect(() => { loadSpots(); }, [auth.accessToken]);

  const visibleSpots = useMemo(() => spots.filter((spot) =>
    !search || `${spot.name} ${spot.city} ${spot.description}`.toLowerCase().includes(search.toLowerCase())
  ), [spots, search]);
  const currentSpot = selectedSpotId ? spots.find((spot) => spot.id === selectedSpotId) : null;

  async function saveSpot(formData) {
    setSaving(true);
    setModalError("");
    try {
      const payload = modalSpot?.id
        ? await adminRequest(auth, `/spots/${encodeURIComponent(modalSpot.id)}`, { method: "PATCH", body: formData })
        : await adminRequest(auth, "/spots", { method: "POST", body: formData });
      if (modalSpot?.id) setSpots((current) => current.map((spot) => spot.id === payload.spot.id ? payload.spot : spot));
      else setSpots((current) => [...current, payload.spot]);
      setModalSpot(undefined);
      setNotice(modalSpot?.id ? "Spot updated." : "Spot added.");
    } catch (saveError) { setModalError(saveError.message); }
    finally { setSaving(false); }
  }

  async function archiveSpot(spot) {
    if (!window.confirm(`Archive ${spot.name}? Existing surf sessions will keep their reference to this spot.`)) return;
    setError("");
    try {
      await adminRequest(auth, `/spots/${encodeURIComponent(spot.id)}`, { method: "DELETE" });
      setSpots((current) => current.filter((entry) => entry.id !== spot.id));
      setSelectedIds((current) => current.filter((id) => id !== spot.id));
      setNotice(`${spot.name} was archived.`);
      if (selectedSpotId === spot.id) onNavigate("admin/spots");
    } catch (archiveError) { setError(archiveError.message); }
  }

  async function archiveSelected() {
    const targets = spots.filter((spot) => selectedIds.includes(spot.id));
    if (!targets.length) { setSelectionMode(false); return; }
    if (!window.confirm(`Archive ${targets.length} selected spot${targets.length === 1 ? "" : "s"}?`)) return;
    for (const spot of targets) {
      try { await adminRequest(auth, `/spots/${encodeURIComponent(spot.id)}`, { method: "DELETE" }); }
      catch (archiveError) { setError(archiveError.message); return; }
    }
    setSpots((current) => current.filter((spot) => !selectedIds.includes(spot.id)));
    setSelectedIds([]);
    setSelectionMode(false);
    setNotice(`${targets.length} spot${targets.length === 1 ? " was" : "s were"} archived.`);
  }

  function toggleSelected(id) {
    setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  const isDetail = Boolean(selectedSpotId);

  return (
    <>
      {!isDetail && <AdminBanner image="/images/spots-banner-kitesurf.png" className="spots-banner" title="Welcome to Surf Spots">
        Welcome to the Spots directory. Here, you can add new locations, update water quality statuses, or remove inactive spots from the map.
      </AdminBanner>}
      <div className="spots-heading-row">
        <div><h1>{isDetail ? currentSpot?.name || "Spot details" : "Surf Spots"}</h1><span className="heading-underline" /></div>
        <div className="spots-page-actions">
          {!isDetail && <button className={`spot-secondary-action ${selectionMode ? "selected-mode" : ""}`} type="button" onClick={() => { if (selectionMode) archiveSelected(); else setSelectionMode(true); }}>
            {selectionMode ? `Delete selected${selectedIds.length ? ` (${selectedIds.length})` : ""}` : "Delete a Spot"}
          </button>}
          {isDetail && currentSpot && <button className="spot-secondary-action" type="button" onClick={() => setModalSpot(currentSpot)}>Modify</button>}
          {isDetail && currentSpot && <button className="spot-secondary-action" type="button" onClick={() => archiveSpot(currentSpot)}>Delete a Spot</button>}
          <button className="spot-primary-action" type="button" onClick={() => { setModalError(""); setModalSpot(null); }}><span aria-hidden="true">＋</span> Add a Spot</button>
          {isDetail && <button className="spot-back-action" type="button" onClick={() => onNavigate("admin/spots")}>Back to spots</button>}
        </div>
      </div>
      {!isDetail && <p className="spots-description">Manage your surf locations, keep their details up to date, and make conditions available to the community.</p>}
      <ErrorNotice message={error} onRetry={loadSpots} />
      {notice && <p className="admin-success" role="status">{notice}</p>}
      {isDetail ? currentSpot ? (
        <SpotDetail spot={currentSpot} />
      ) : !loading && <div className="admin-empty-state">This spot could not be found.</div> : null}
      {!isDetail && (
        loading ? <div className="admin-empty-state">Loading spots…</div> : visibleSpots.length ? (
          <div className="spot-card-grid">
            {visibleSpots.map((spot) => (
              <SpotCard
                key={spot.id}
                spot={spot}
                selectionMode={selectionMode}
                selected={selectedIds.includes(spot.id)}
                menuOpen={openMenuId === spot.id}
                onSelect={() => toggleSelected(spot.id)}
                onOpen={() => onNavigate(`admin/spot/${encodeURIComponent(spot.id)}`)}
                onMenu={() => setOpenMenuId((current) => current === spot.id ? null : spot.id)}
                onEdit={() => { setModalError(""); setModalSpot(spot); setOpenMenuId(null); }}
                onDelete={() => { setOpenMenuId(null); archiveSpot(spot); }}
              />
            ))}
          </div>
        ) : <div className="admin-empty-state">
          <span>{search ? "No spots match your search." : "No surf spots yet. Add the first spot to get started."}</span>
          {!search && <button className="spots-empty-add" type="button" onClick={() => { setModalError(""); setModalSpot(null); }}><span aria-hidden="true">＋</span> Add a Spot</button>}
        </div>
      )}
      {modalSpot !== undefined && modalSpot !== false && (
        <SpotEditor key={modalSpot?.id || "new-spot"} spot={modalSpot || null} onClose={() => setModalSpot(undefined)} onSave={saveSpot} saving={saving} error={modalError} />
      )}
    </>
  );
}

function SpotCard({ spot, selectionMode, selected, menuOpen, onSelect, onOpen, onMenu, onEdit, onDelete }) {
  return (
    <article className={`spot-card ${selected ? "spot-selected" : ""}`}>
      <button type="button" className="spot-card-main" onClick={selectionMode ? onSelect : onOpen} aria-label={`${selectionMode ? "Select" : "View"} ${spot.name}`}>
        <img src={spot.imageUrl || "/images/spot-card-ocean.png"} alt="" />
        <span className="spot-card-gradient" />
        {selectionMode && <span className="spot-select-check">{selected ? "✓" : ""}</span>}
        <span className="spot-card-copy"><strong>{spot.name}</strong><small>{spot.city}{spot.category ? ` · ${spot.category}` : ""}</small><span>{spot.description || "Open the spot to view surf conditions and details."}</span><em>See More →</em></span>
      </button>
      <button type="button" className="spot-card-menu-button" aria-label={`Options for ${spot.name}`} onClick={onMenu}><Icon name="more" size={22} /></button>
      {menuOpen && <div className="spot-card-menu"><button type="button" onClick={onEdit}>Modify</button><button type="button" onClick={onDelete}>Delete</button></div>}
    </article>
  );
}

function SpotDetail({ spot }) {
  return (
    <section className="spot-detail-view">
      <p className="spot-detail-copy">{spot.description || `${spot.name} is a surf location in ${spot.city}. Check current conditions before heading out.`}</p>
      <div className="spot-detail-meta"><span><Icon name="pin" size={18} />{spot.city}</span><span>{spot.category || "Surf spot"}</span><span>{spot.conditions?.safetyStatus || "Safety status unknown"}</span></div>
      <div className="spot-detail-grid">
        <div className="spot-detail-image"><img src={spot.imageUrl || "/images/spot-card-ocean.png"} alt={`${spot.name}, ${spot.city}`} /><span>{spot.name}</span></div>
      </div>
      {spot.conditions?.source === "open-meteo" && <p className="spot-weather-note">Wave height: {spot.conditions.waveHeightMeters ?? "—"} m · Wind: {spot.conditions.windSpeedKmh ?? "—"} km/h</p>}
    </section>
  );
}
