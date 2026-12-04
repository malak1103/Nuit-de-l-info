(() => {
  const STORE = "waveguard-reports-v1";
  const TYPES = { dechet: ["Déchets visibles", "⌑"], chimique: ["Pollution chimique", "◈"], bacteriologique: ["Alerte bactériologique", "✳"], autre: ["Autre observation", "⌁"] };
  const SPOTS = { "cote-sauvage": "La Côte Sauvage", "biarritz-grande-plage": "Grande Plage", "lacanau-ocean": "Lacanau Océan" };
  const $ = (selector) => document.querySelector(selector);
  const ui = { reports: $("#report-list"), toast: $("#toast"), network: $("#network-value"), peers: $("#peer-count"), form: $("#report-form"), reportDialog: $("#report-dialog"), roomDialog: $("#room-dialog"), roomCode: $("#room-code"), roomCodeWrap: $("#room-code-wrap") };
  let reports = [];
  let db;
  let peer;
  let hostConnection;
  let isRoomHost = false;
  const connections = new Map();
  const connectionTimers = new WeakMap();
  const deviceId = localStorage.getItem("waveguard-device") || crypto.randomUUID();
  localStorage.setItem("waveguard-device", deviceId);
  let toastTimer;

  function showToast(message) { ui.toast.textContent = message; ui.toast.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => ui.toast.classList.remove("show"), 2800); }
  function openDialog(dialog) { if (typeof dialog.showModal === "function") dialog.showModal(); }
  function openDb() { return new Promise((resolve, reject) => { const request = indexedDB.open(STORE, 1); request.onupgradeneeded = () => request.result.createObjectStore("reports", { keyPath: "id" }); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); }); }
  function saveReport(report) { reports = [report, ...reports.filter((item) => item.id !== report.id)].sort((a, b) => b.createdAt.localeCompare(a.createdAt)); const tx = db.transaction("reports", "readwrite"); tx.objectStore("reports").put(report); tx.oncomplete = render; }
  function render() {
    const list = ui.reports;
    $("#stat-reports").textContent = String(reports.length).padStart(2, "0");
    $(".nav-live-count").textContent = reports.length;
    if (!reports.length) { list.innerHTML = '<div class="empty-state"><span class="empty-icon">⌁</span><strong>Le littoral est calme pour l’instant.</strong><span>Les prochains signalements s’afficheront ici et chez tes pairs.</span></div>'; $("#ocean-value").textContent = "Veille active"; $("#ocean-foot").textContent = "Les observations apparaîtront ici"; return; }
    list.innerHTML = reports.slice(0, 8).map((report) => { const [label, icon] = TYPES[report.type] || TYPES.autre; const when = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(report.createdAt)); return `<article class="report-item"><span class="report-type-icon ${report.type}">${icon}</span><div class="report-body"><strong>${escapeHtml(label)} · ${escapeHtml(SPOTS[report.spotId] || report.spotId)}</strong><p>${escapeHtml(report.description)}</p><div class="report-meta"><span>${escapeHtml(report.status || "nouveau")}</span><span>${when}</span><span>${escapeHtml(report.author || "Surfeur anonyme")}</span></div></div><button class="delete-report" data-report-id="${escapeHtml(report.id)}" aria-label="Supprimer cette copie locale">×</button></article>`; }).join("");
    list.querySelectorAll(".delete-report").forEach((button) => button.addEventListener("click", () => { const tx = db.transaction("reports", "readwrite"); tx.objectStore("reports").delete(button.dataset.reportId); tx.oncomplete = () => { reports = reports.filter((report) => report.id !== button.dataset.reportId); render(); showToast("Copie locale supprimée. Les copies des pairs restent inchangées."); }; }));
    const last = reports[0]; const latestType = TYPES[last.type]?.[0] || "Observation reçue"; $("#ocean-value").textContent = "Observation reçue"; $("#ocean-foot").textContent = `${latestType} · ${SPOTS[last.spotId] || last.spotId}`;
  }
  function escapeHtml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]); }
  function setConnectionMessage(title, subtitle, foot) { $("#connection-title").textContent = title; $("#connection-subtitle").textContent = subtitle; $("#network-foot").textContent = foot; }
  function peerErrorMessage(type) {
    if (type === "unavailable-id") return "Ce code de cercle est déjà utilisé.";
    if (type === "peer-unavailable") return "Hôte introuvable. Vérifie le code et demande à l’hôte de garder la page ouverte.";
    if (type === "network" || type === "socket-error" || type === "server-error") return "Le service de signalisation est inaccessible. Vérifie la connexion Internet des deux PC.";
    if (type === "browser-incompatible") return "Ce navigateur ne prend pas en charge WebRTC. Essaie une version récente de Chrome, Firefox ou Edge.";
    return `Connexion P2P interrompue (${type || "erreur inconnue"}).`;
  }
  function peerCount() { const count = connections.size; ui.peers.textContent = `${count} pair${count === 1 ? "" : "s"} connecté${count === 1 ? "" : "s"}`; ui.network.textContent = count ? `${count} pair${count === 1 ? "" : "s"}` : "Local"; $("#network-foot").textContent = count ? "Échanges directs actifs" : "En attente de pairs"; $("#connection-title").textContent = count ? "Ton cercle est connecté" : "Tu es en local"; $("#connection-subtitle").textContent = count ? "Les observations se synchronisent." : "Crée un cercle ou rejoins un pair."; $("#connection-icon").textContent = count ? "✓" : "⌁"; $("#network-indicator").classList.toggle("connected", Boolean(count)); }
  function send(connection, payload) { if (connection?.open) connection.send(payload); }
  function broadcast(report, exceptId) { for (const [id, connection] of connections) if (id !== exceptId) send(connection, { type: "report", report }); }
  function receive(connection, message) {
    if (!message || typeof message !== "object") return;
    if (message.type === "hello" && isRoomHost) { send(connection, { type: "sync", reports }); return; }
    if (message.type === "sync" && Array.isArray(message.reports)) { for (const report of message.reports.slice(0, 500)) if (validReport(report)) saveReport(report); return; }
    if (message.type === "report" && validReport(message.report)) { const existed = reports.some((item) => item.id === message.report.id); if (!existed) { saveReport(message.report); if (peer?.id === message.hostId || connection === hostConnection) broadcast(message.report, connection.peer); else if (hostConnection) send(hostConnection, { type: "report", report: message.report }); } }
  }
  function validReport(report) { return report && typeof report.id === "string" && typeof report.description === "string" && report.description.length <= 500 && Object.hasOwn(TYPES, report.type) && typeof report.spotId === "string" && typeof report.createdAt === "string"; }
  function attachConnection(connection, isHost) {
    let wasOpened = false;
    connection.on("open", () => { wasOpened = true; clearTimeout(connectionTimers.get(connection)); connections.set(connection.peer, connection); peerCount(); if (isHost) send(connection, { type: "hello", hostId: peer.id }); else if (peer?.id) send(connection, { type: "hello", hostId: peer.id }); });
    connection.on("data", (message) => receive(connection, message));
    connection.on("close", () => { clearTimeout(connectionTimers.get(connection)); connections.delete(connection.peer); peerCount(); if (!wasOpened) { const message = "Le canal P2P s’est fermé avant la connexion. Le réseau peut bloquer WebRTC."; setConnectionMessage("Connexion échouée", message, "Essaie un autre réseau ou vérifie le code du cercle."); showToast(message); } });
    connection.on("error", (error) => { clearTimeout(connectionTimers.get(connection)); connections.delete(connection.peer); peerCount(); const message = peerErrorMessage(error?.type); setConnectionMessage("Connexion échouée", message, "Vérifie le code, l’hôte et le réseau des deux PC."); showToast(message); });
  }
  function startPeer(id) {
    if (!window.Peer) { showToast("La bibliothèque P2P n’est pas accessible. Vérifie ta connexion internet."); return null; }
    peer = new Peer(id, { debug: 0 });
    peer.on("connection", (connection) => attachConnection(connection, true));
    peer.on("error", (error) => { console.warn("WaveGuard P2P:", error.type); if (hostConnection) { clearTimeout(connectionTimers.get(hostConnection)); hostConnection.close(); hostConnection = null; } const message = peerErrorMessage(error.type); setConnectionMessage("Connexion échouée", message, "Vérifie le code, l’hôte et le réseau des deux PC."); showToast(message); });
    peer.on("disconnected", () => { $("#network-foot").textContent = "Réseau de signalisation interrompu"; });
    return peer;
  }
  function makeCode() { const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; const bytes = crypto.getRandomValues(new Uint8Array(6)); return `WG-${Array.from(bytes, (byte) => chars[byte % chars.length]).join("")}`; }
  $("#new-report").addEventListener("click", () => openDialog(ui.reportDialog));
  $("#share-main").addEventListener("click", () => shareCircle());
  $("#share-top").addEventListener("click", () => shareCircle());
  $("#create-room").addEventListener("click", () => {
    if (peer && !peer.destroyed) { showToast(`Ton cercle est prêt : ${ui.roomCode.textContent}`); return; }
    const code = makeCode(); const id = `waveguard-${code.toLowerCase().replace("-", "")}`; const created = startPeer(id);
    if (!created) return;
    isRoomHost = true;
    created.on("open", () => { ui.roomCode.textContent = code; ui.roomCodeWrap.classList.remove("hidden"); $("#connection-title").textContent = "Ton cercle est prêt"; $("#connection-subtitle").textContent = "Partage le code avec les surfeurs de confiance."; $("#network-foot").textContent = "En attente de pairs"; showToast("Cercle créé. Partage le code avec tes pairs."); });
  });
  $("#join-room").addEventListener("click", () => openDialog(ui.roomDialog));
  $("#room-form").addEventListener("submit", (event) => { event.preventDefault(); const code = new FormData(event.currentTarget).get("roomCode").trim().toUpperCase(); if (!/^WG-[A-HJ-NP-Z2-9]{6}$/.test(code)) { showToast("Code invalide. Il doit ressembler à WG-7K4M9Q."); return; } const id = `waveguard-${code.toLowerCase().replace(/[^a-z0-9]/g, "")}`; const created = startPeer(); if (!created) return; isRoomHost = false; setConnectionMessage("Connexion en cours…", "Recherche de l’hôte du cercle.", "Connexion WebRTC en cours…"); created.on("open", () => { const connection = created.connect(id, { reliable: true }); hostConnection = connection; connectionTimers.set(connection, setTimeout(() => { if (!connection.open) { connection.close(); const message = "Connexion directe impossible. Les deux réseaux peuvent bloquer WebRTC."; setConnectionMessage("Pair injoignable", message, "Essaie un autre réseau ou un navigateur récent."); showToast(message); } }, 18000)); attachConnection(connection, false); ui.roomDialog.close(); }); });
  ui.form.addEventListener("submit", (event) => { event.preventDefault(); const fields = new FormData(ui.form); const report = { id: crypto.randomUUID(), spotId: fields.get("spotId"), type: fields.get("type"), description: fields.get("description").trim(), createdAt: new Date().toISOString(), status: "nouveau", author: "Surfeur anonyme", deviceId }; if (!report.description) return; saveReport(report); if (hostConnection?.open) send(hostConnection, { type: "report", report }); else broadcast(report); ui.reportDialog.close(); ui.form.reset(); showToast(connections.size ? "Observation partagée avec ton cercle." : "Observation enregistrée sur cet appareil."); });
  $("#copy-room").addEventListener("click", async () => { try { await navigator.clipboard.writeText(ui.roomCode.textContent); showToast("Code copié. Envoie-le à tes pairs."); } catch { showToast(`Code du cercle : ${ui.roomCode.textContent}`); } });
  $("#network-help").addEventListener("click", () => openDialog($("#info-dialog")));
  $("#export-data").addEventListener("click", () => { const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), reports }, null, 2)], { type: "application/json" }); const url = URL.createObjectURL(blob); const anchor = Object.assign(document.createElement("a"), { href: url, download: "waveguard-observations.json" }); anchor.click(); URL.revokeObjectURL(url); showToast("Tes observations ont été exportées."); });
  document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => button.closest("dialog").close()));
  document.querySelectorAll(".spot-row").forEach((button) => button.addEventListener("click", () => { $("#report-form [name=spotId]").value = button.dataset.spot; openDialog(ui.reportDialog); }));
  function shareCircle() { if (!ui.roomCode.textContent) { showToast("Crée d’abord un cercle pour obtenir un code."); return; } navigator.clipboard?.writeText(ui.roomCode.textContent).then(() => showToast("Code du cercle copié. Partage-le avec tes pairs."), () => showToast(`Code du cercle : ${ui.roomCode.textContent}`)); }
  openDb().then((database) => { db = database; const request = db.transaction("reports", "readonly").objectStore("reports").getAll(); request.onsuccess = () => { reports = request.result.sort((a, b) => b.createdAt.localeCompare(a.createdAt)); render(); }; }).catch(() => showToast("Le stockage local est indisponible dans ce navigateur."));
})();
