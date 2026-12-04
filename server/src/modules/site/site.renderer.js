const PAGE_WIDTH = 80;
const BOX_CONTENT_WIDTH = 76;
const ANSI = { cyan: "\u001b[36m", green: "\u001b[32m", yellow: "\u001b[33m", reset: "\u001b[0m" };

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function wrapText(value, width) {
  const words = String(value ?? "").split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (word.length > width) {
      if (line) lines.push(line);
      line = "";
      for (let index = 0; index < word.length; index += width) lines.push(word.slice(index, index + width));
      continue;
    }
    if (line && `${line} ${word}`.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function frame() {
  return `+${"-".repeat(PAGE_WIDTH - 2)}+`;
}

function boxLine(text = "", color = null) {
  const content = String(text).slice(0, BOX_CONTENT_WIDTH);
  const padded = `${content}${" ".repeat(BOX_CONTENT_WIDTH - content.length)}`;
  const visible = color ? `${ANSI[color]}${padded}${ANSI.reset}` : padded;
  return `| ${visible} |`;
}

function center(text) {
  const value = String(text).slice(0, BOX_CONTENT_WIDTH);
  const left = Math.floor((BOX_CONTENT_WIDTH - value.length) / 2);
  return `${" ".repeat(left)}${value}`;
}

function section(title) {
  const label = `-- ${title} `;
  return `+${label}${"-".repeat(Math.max(0, PAGE_WIDTH - label.length - 2))}+`;
}

function renderHome(data) {
  const lines = [frame(), boxLine(center("WAVEGUARD  /  SURF - OBSERVE - PROTECT"), "cyan"), frame(), ""];
  for (const sentence of [
    "Recordez les pollutions observees pendant vos sessions de surf.",
    "Consultez les signalements partages sur les spots du littoral.",
    "Contribuez aux donnees utiles a la sante des usagers de l'ocean."
  ]) lines.push(...wrapText(sentence, PAGE_WIDTH));
  lines.push("", section("TABLEAU DE BORD"));
  lines.push(`  Signalements enregistres : ${data.totals.reports}`);
  lines.push(`  Signalements a suivre    : ${data.totals.open}`);
  lines.push(`  Spots suivis             : ${data.totals.spots}`);
  lines.push("", section("PARCOURS"));
  lines.push("  $ SITE=https://votre-site");
  lines.push("  $ curl -sL \"$SITE/spots\"       Spots observes");
  lines.push("  $ curl -sL \"$SITE/pollution\"   Signalements recents");
  lines.push("  $ curl -sL \"$SITE/stats\"       Statistiques du littoral");
  lines.push("", section("AGIR - AJOUTER UN SIGNALEMENT"));
  lines.push("  curl -sL -d 'spotId=plage&type=dechet&description=sac' \\");
  lines.push("    \"$SITE/pollution\"");
  lines.push("  Types : dechet, chimique, bacteriologique, autre");
  lines.push("", "  Meme donnees pour le web et le terminal. Chaque observation compte.", "", frame());
  return lines.join("\n");
}

function renderSpots(data) {
  const lines = [frame(), boxLine(center("WAVEGUARD  /  SPOTS OBSERVES"), "cyan"), frame(), ""];
  for (const spot of data.spots) {
    lines.push(...wrapText(`${spot.name} - ${spot.city}`, PAGE_WIDTH));
    lines.push(`  ID: ${spot.id}`);
    lines.push(`  Signalements: ${spot.reportCount}`);
    lines.push(`  Voir: /pollution?spotId=${spot.id}`, "");
  }
  lines.push(...wrapText("Un compteur a zero signifie qu'aucun signalement n'est encore enregistre pour ce spot.", PAGE_WIDTH));
  lines.push("", "  Retour accueil: /", "  Tous les signalements: /pollution", "", frame());
  return lines.join("\n");
}

function renderPollution(data) {
  const lines = [frame(), boxLine(center("WAVEGUARD  /  SIGNALEMENTS"), "cyan"), frame(), ""];
  if (data.reports.length === 0) lines.push("Aucun signalement enregistre pour le moment.", "");
  for (const report of data.reports.slice(0, 20)) {
    const color = report.status === "traite" ? "green" : "yellow";
    lines.push(boxLine(`${report.type.toUpperCase()} | ${report.status.toUpperCase()} | ${report.spotId}`, color));
    lines.push(`  ID: ${report.id}`);
    lines.push(`  Observe: ${report.observedAt.replace("T", " ").slice(0, 16)} UTC`);
    for (const descriptionLine of wrapText(report.description, 72)) lines.push(`  ${descriptionLine}`);
    lines.push("");
  }
  lines.push(section("AJOUTER UNE OBSERVATION"));
  lines.push("  curl -sL -d 'spotId=plage&type=dechet&description=sac' \\");
  lines.push("    \"$SITE/pollution\"");
  lines.push("  Le nouveau signalement apparait sur cette page et sur le site web.");
  lines.push("", "  Spots: /spots   |   Statistiques: /stats   |   Accueil: /", "", frame());
  return lines.join("\n");
}

function renderStats(data) {
  const lines = [frame(), boxLine(center("WAVEGUARD  /  ETAT DU LITTORAL"), "cyan"), frame(), ""];
  lines.push(`Total: ${data.totals.reports} observation(s)`, `A suivre: ${data.totals.open}`, "", section("PAR STATUT"));
  const maxStatus = Math.max(1, ...Object.values(data.statusCounts));
  for (const [status, count] of Object.entries(data.statusCounts)) {
    const bar = "#".repeat(Math.round((count / maxStatus) * 24));
    lines.push(`  ${status.padEnd(16)} ${String(count).padStart(3)}  ${bar}`);
  }
  lines.push("", section("PAR TYPE"));
  const maxType = Math.max(1, ...Object.values(data.typeCounts));
  for (const [type, count] of Object.entries(data.typeCounts)) {
    const bar = "#".repeat(Math.round((count / maxType) * 24));
    lines.push(`  ${type.padEnd(20)} ${String(count).padStart(3)}  ${bar}`);
  }
  lines.push("", "  Consultez /pollution pour les details et /spots pour les lieux.", "", frame());
  return lines.join("\n");
}

export function renderTerminalPage(page, data) {
  const output = {
    home: renderHome,
    spots: renderSpots,
    pollution: renderPollution,
    stats: renderStats
  }[page](data);
  return `${output}\n`;
}

function renderReportsHtml(reports) {
  if (reports.length === 0) return '<p class="empty">Aucun signalement pour le moment. Ajoutez la premiere observation.</p>';
  return reports.map(report => `<article class="report"><div><strong>${escapeHtml(report.type)}</strong><span class="badge">${escapeHtml(report.status)}</span></div><h3>${escapeHtml(report.spotId)}</h3><p>${escapeHtml(report.description)}</p><small>Observe le ${escapeHtml(report.observedAt)}</small></article>`).join("");
}

export function renderHtmlPage(page, data, { created = false } = {}) {
  const copy = {
    home: { title: "WaveGuard", subtitle: "Surfez. Observez. Protegez." },
    spots: { title: "Spots observes", subtitle: "Les lieux et leurs signalements." },
    pollution: { title: "Signalements", subtitle: "Observations partagees par les surfeurs." },
    stats: { title: "Etat du littoral", subtitle: "Un apercu des observations enregistrees." }
  }[page];
  const nav = [["/", "Accueil"], ["/spots", "Spots"], ["/pollution", "Signalements"], ["/stats", "Statistiques"]]
    .map(([href, label]) => `<a href="${href}">${label}</a>`).join("");
  let content = "";

  if (page === "home") {
    content = `<section class="hero"><p class="eyebrow">SURF · OBSERVE · PROTEGE</p><h2>La mer nous parle.<br>Gardons les yeux ouverts.</h2><p>WaveGuard aide les surfeurs a partager leurs observations du littoral et a documenter les pollutions qui touchent les usagers de l'ocean.</p><div class="metrics"><div><b>${data.totals.reports}</b><span>observations</span></div><div><b>${data.totals.open}</b><span>a suivre</span></div><div><b>${data.totals.spots}</b><span>spots suivis</span></div></div></section><section><div class="section-title"><h2>Observations recentes</h2><a href="/pollution">Tout voir →</a></div><div class="cards">${renderReportsHtml(data.recentReports)}</div></section>`;
  } else if (page === "spots") {
    content = `<section class="cards">${data.spots.map(spot => `<article class="spot"><p class="eyebrow">${escapeHtml(spot.city)}</p><h2>${escapeHtml(spot.name)}</h2><p>${spot.reportCount} signalement(s) enregistre(s)</p><a href="/pollution?spotId=${encodeURIComponent(spot.id)}">Voir les observations →</a></article>`).join("")}</section><p class="note">Les compteurs reposent sur les signalements WaveGuard, pas sur une mesure officielle de la qualite de l'eau.</p>`;
  } else if (page === "pollution") {
    const notice = created ? '<p class="success">Signalement enregistre. Merci de contribuer a la veille du littoral.</p>' : "";
    content = `${notice}<section class="submit"><h2>Observer une pollution</h2><form method="post" action="/pollution"><label>Spot ID<input name="spotId" required maxlength="100" placeholder="cote-sauvage"></label><label>Type<select name="type" required><option value="dechet">Dechet</option><option value="chimique">Chimique</option><option value="bacteriologique">Bacteriologique</option><option value="autre">Autre</option></select></label><label>Description<textarea name="description" required maxlength="2000" placeholder="Decrivez ce que vous avez observe"></textarea></label><button type="submit">Publier l'observation</button></form></section><section><div class="section-title"><h2>Signalements partages</h2><span>${data.totals.reports} total</span></div><div class="cards">${renderReportsHtml(data.reports)}</div></section>`;
  } else {
    const statCards = Object.entries(data.statusCounts).map(([status, count]) => `<article class="spot"><p class="eyebrow">STATUT</p><h2>${escapeHtml(status)}</h2><strong class="big-number">${count}</strong></article>`).join("");
    const typeCards = Object.entries(data.typeCounts).map(([type, count]) => `<div class="bar-row"><span>${escapeHtml(type)}</span><meter min="0" max="${Math.max(1, data.totals.reports)}" value="${count}"></meter><b>${count}</b></div>`).join("");
    content = `<section class="metrics"><div><b>${data.totals.reports}</b><span>observations</span></div><div><b>${data.totals.open}</b><span>a suivre</span></div></section><section class="cards">${statCards}</section><section class="submit"><h2>Observations par type</h2>${typeCards}</section><p class="note">Ces chiffres refletent les signalements saisis dans WaveGuard. Ils ne remplacent pas des analyses sanitaires.</p>`;
  }

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="description" content="Observations de pollution sur les spots de surf."><title>${escapeHtml(copy.title)} · WaveGuard</title><style>
    :root{color-scheme:light;--ink:#123b40;--muted:#527176;--sea:#087f83;--foam:#eff8f5;--line:#d5e7e2;--sand:#f8f6ef}*{box-sizing:border-box}body{margin:0;background:var(--sand);color:var(--ink);font:16px/1.6 system-ui,Segoe UI,sans-serif}a{color:var(--sea);font-weight:700;text-decoration:none}a:hover{text-decoration:underline}.top{background:#073b40;color:#f1fffa;padding:14px max(5vw,20px);display:flex;justify-content:space-between;align-items:center;gap:20px}.brand{font-weight:900;letter-spacing:.08em}.top nav{display:flex;gap:18px;flex-wrap:wrap}.top nav a{color:#d7f4e8}.wrap{max-width:1080px;margin:auto;padding:34px 22px 70px}.page-head{margin:0 0 24px}.page-head h1{font-size:clamp(2rem,5vw,3rem);line-height:1.1;margin:.1em 0}.page-head p,.note{color:var(--muted)}.hero{background:linear-gradient(125deg,#d9f1e6,#c6e7dc 55%,#a7d6d1);border-radius:26px;padding:clamp(26px,6vw,64px);margin-bottom:42px}.eyebrow{font-size:.76rem;letter-spacing:.14em;font-weight:800;color:var(--sea);text-transform:uppercase}.hero h2{font-size:clamp(2rem,5vw,3.8rem);line-height:1.04;max-width:700px;margin:12px 0}.hero>p:not(.eyebrow){max-width:660px;color:#355b5c;font-size:1.08rem}.metrics{display:flex;gap:14px;flex-wrap:wrap;margin-top:30px}.metrics>div{background:#ffffffb8;border:1px solid #fff;border-radius:16px;padding:14px 22px;min-width:135px}.metrics b,.metrics span{display:block}.metrics b{font-size:1.7rem}.metrics span,small{color:var(--muted)}.section-title{display:flex;justify-content:space-between;align-items:center;gap:18px;margin:26px 0 14px}.section-title h2{margin:0}.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:16px}.report,.spot,.submit{background:white;border:1px solid var(--line);border-radius:18px;padding:20px}.report h3,.spot h2{margin:.5em 0}.report p{overflow-wrap:anywhere}.badge{float:right;border-radius:999px;background:#e1f3eb;padding:3px 10px;color:#17694f;font-size:.8rem}.submit{margin:0 0 32px;background:var(--foam)}form{display:grid;gap:14px;max-width:620px}label{display:grid;gap:5px;font-weight:700}input,select,textarea{width:100%;font:inherit;border:1px solid #bad2cc;border-radius:9px;padding:11px;background:white;color:var(--ink)}textarea{min-height:90px}button{border:0;border-radius:999px;background:var(--sea);color:white;font:inherit;font-weight:800;padding:12px 20px;cursor:pointer;width:max-content}.success{background:#e1f3eb;padding:14px;border-radius:12px;color:#17694f}.empty,.note{padding:16px}.big-number{font-size:2rem}.bar-row{display:grid;grid-template-columns:1fr 2fr 35px;align-items:center;gap:10px;padding:6px 0}meter{width:100%;height:14px}footer{border-top:1px solid var(--line);padding:20px max(5vw,20px);color:var(--muted)}@media(max-width:600px){.top{align-items:flex-start;flex-direction:column}.top nav{gap:12px}.wrap{padding-top:22px}}
    </style></head><body><header class="top"><a class="brand" href="/">WAVEGUARD</a><nav>${nav}</nav></header><main class="wrap"><header class="page-head"><h1>${escapeHtml(copy.title)}</h1><p>${escapeHtml(copy.subtitle)}</p></header>${content}</main><footer>WaveGuard · Observer le littoral, partager les faits · <a href="/stats">Voir les donnees</a></footer></body></html>`;
}
