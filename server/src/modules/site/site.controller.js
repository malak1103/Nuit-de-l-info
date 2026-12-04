import { createPollutionReport } from "../pollution/pollution.service.js";
import { getSiteData } from "./site.service.js";
import { renderHtmlPage, renderTerminalPage } from "./site.renderer.js";
import { fileURLToPath } from "node:url";

const browserApp = fileURLToPath(new URL("../../../../client/dist/index.html", import.meta.url));

function wantsTerminal(req) {
  const accept = (req.get("accept") ?? "").toLowerCase();
  const userAgent = (req.get("user-agent") ?? "").toLowerCase();
  if (accept.includes("text/html")) return false;
  return /\b(curl|wget)\//.test(userAgent) || accept.includes("text/plain") || accept === "*/*" || !accept;
}

function currentPage(path) {
  if (path === "/") return "home";
  if (path === "/spots") return "spots";
  if (path === "/pollution") return "pollution";
  if (path === "/stats") return "stats";
  return null;
}

export function getPage(req, res) {
  const page = currentPage(req.path);
  if (!page) return res.status(404).type("text/plain; charset=utf-8").send("Page inconnue. Essayez /, /spots, /pollution ou /stats.\n");
  const data = getSiteData({ spotId: req.query.spotId });
  res.vary("Accept").vary("User-Agent");
  if (wantsTerminal(req)) {
    return res.status(200).type("text/plain; charset=utf-8").send(renderTerminalPage(page, data));
  }
  if (page === "home") {
    return res.sendFile(browserApp, (error) => {
      if (error && !res.headersSent) return res.type("html").send(renderHtmlPage(page, data));
    });
  }
  return res.status(200).type("html").send(renderHtmlPage(page, data, { created: req.query.created === "1" }));
}

export function createSiteReport(req, res) {
  try {
    const report = createPollutionReport(req.body);
    if (wantsTerminal(req)) {
      const body = [
        "WAVEGUARD - Signalement enregistre",
        `ID: ${report.id}`,
        `Spot: ${report.spotId}`,
        `Type: ${report.type}`,
        `Statut: ${report.status}`,
        "",
        "Retrouvez-le sur /pollution et consultez les donnees sur /stats."
      ].join("\n");
      return res.status(201).type("text/plain; charset=utf-8").send(`${body}\n`);
    }
    return res.redirect(303, "/pollution?created=1");
  } catch (error) {
    const status = error.status ?? 500;
    const message = error.status ? error.message : "Erreur interne du serveur.";
    if (wantsTerminal(req)) return res.status(status).type("text/plain; charset=utf-8").send(`Erreur: ${message}\n`);
    return res.status(status).type("html").send(`<!doctype html><html lang="fr"><meta charset="utf-8"><title>Erreur · WaveGuard</title><body><h1>Signalement non enregistre</h1><p>${message}</p><p><a href="/pollution">Retour aux signalements</a></p></body></html>`);
  }
}
