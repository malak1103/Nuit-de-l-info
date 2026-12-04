import * as pollutionService from "./pollution.service.js";

function sendError(res, error) {
  return res.status(error.status ?? 500).json({ success: false, message: error.message ?? "Erreur interne." });
}

export function createReport(req, res) {
  try {
    const report = pollutionService.createPollutionReport(req.body);
    return res.status(201).json({ success: true, data: report });
  } catch (error) {
    return sendError(res, error);
  }
}

export function listReports(req, res) {
  try {
    const data = pollutionService.listPollutionReports({ spotId: req.query.spotId, status: req.query.status });
    return res.status(200).json({ success: true, count: data.length, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export function getReport(req, res) {
  const data = pollutionService.getPollutionReport(req.params.id);
  if (!data) return res.status(404).json({ success: false, message: "Signalement introuvable." });
  return res.status(200).json({ success: true, data });
}

export function updateStatus(req, res) {
  try {
    const data = pollutionService.updatePollutionStatus(req.params.id, req.body?.status);
    if (!data) return res.status(404).json({ success: false, message: "Signalement introuvable." });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export function deleteReport(req, res) {
  try {
    const deleted = pollutionService.deletePollutionReport(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: "Signalement introuvable." });
    return res.status(200).json({ success: true, data: { id: req.params.id } });
  } catch (error) {
    return sendError(res, error);
  }
}
