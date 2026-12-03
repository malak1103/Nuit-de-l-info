import * as pollution from "../pollution/pollution.service.js";

export const TERMINAL_HELP = [
  "WaveGuard CLI (via HTTP/curl)",
  "GET /api/pollution?spotId=<spot> : lister les signalements d'un spot",
  "POST /api/pollution avec JSON : créer un signalement",
  "PATCH /api/pollution/<id>/status avec {\"status\":\"en_cours\"} : modifier son statut",
  "POST /api/terminal/commands avec {\"command\":\"pollution.list\",\"args\":{\"spotId\":\"...\"}}",
  "Commandes autorisées : pollution.list, pollution.get, pollution.status"
].join("\n");

// La commande est une action allow-listée, jamais du code shell arbitraire.
export function executeTerminalCommand({ command, args = {} } = {}) {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw Object.assign(new Error("args doit être un objet JSON."), { status: 400 });
  }
  switch (command) {
    case "pollution.list":
      return pollution.listPollutionReports({ spotId: args.spotId, status: args.status });
    case "pollution.get": {
      const report = pollution.getPollutionReport(args.id);
      if (!report) throw Object.assign(new Error("Signalement introuvable."), { status: 404 });
      return report;
    }
    case "pollution.status": {
      const report = pollution.updatePollutionStatus(args.id, args.status);
      if (!report) throw Object.assign(new Error("Signalement introuvable."), { status: 404 });
      return report;
    }
    default:
      throw Object.assign(new Error("Commande inconnue. Consultez /api/terminal/help."), { status: 400 });
  }
}
