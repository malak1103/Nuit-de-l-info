import { listPollutionReports } from "../pollution/pollution.service.js";

export const SURF_SPOTS = Object.freeze([
  { id: "cote-sauvage", name: "Cote Sauvage", city: "La Tremblade" },
  { id: "biarritz-grande-plage", name: "Grande Plage", city: "Biarritz" },
  { id: "lacanau-ocean", name: "Lacanau Ocean", city: "Lacanau" }
]);

export function getSiteData({ spotId } = {}) {
  const reports = listPollutionReports({ spotId });
  const statusCounts = Object.fromEntries(["nouveau", "en_cours", "traite", "rejete"].map(status => [
    status,
    reports.filter(report => report.status === status).length
  ]));
  const typeCounts = Object.fromEntries(["dechet", "chimique", "bacteriologique", "autre"].map(type => [
    type,
    reports.filter(report => report.type === type).length
  ]));
  const knownSpots = SURF_SPOTS.map(spot => ({
    ...spot,
    reportCount: reports.filter(report => report.spotId === spot.id).length
  }));
  const knownIds = new Set(knownSpots.map(spot => spot.id));
  const reportedSpots = [...new Set(reports.map(report => report.spotId))]
    .filter(id => !knownIds.has(id))
    .map(id => ({
      id,
      name: id,
      city: reports.find(report => report.spotId === id)?.city || "Spot signale",
      reportCount: reports.filter(report => report.spotId === id).length
    }));
  const spots = [...knownSpots, ...reportedSpots];

  return {
    reports,
    recentReports: reports.slice(0, 5),
    spots,
    statusCounts,
    typeCounts,
    totals: {
      reports: reports.length,
      open: statusCounts.nouveau + statusCounts.en_cours,
      spots: spots.length
    }
  };
}
