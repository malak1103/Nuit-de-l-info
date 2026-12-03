import { randomUUID } from "node:crypto";
import { saveStore, store } from "../data/store.js";
import { fetchOpenMeteoConditions, isThunderstormCode } from "./openMeteoService.js";
import { broadcastWeatherUpdate, sendToUser } from "./realtimeHub.js";

const DEFAULT_REFRESH_INTERVAL_MS = 15 * 60 * 1000;
let currentRefresh = null;

export function getWeatherRefreshIntervalMs() {
  const configured = Number(process.env.WEATHER_REFRESH_INTERVAL_MS);
  return Number.isFinite(configured) && configured >= 60_000
    ? configured
    : DEFAULT_REFRESH_INTERVAL_MS;
}

export function createThunderstormAlertsForSpot(spot, conditions, createdAt = new Date().toISOString()) {
  const thunderstormExpected = isThunderstormCode(conditions.weatherCode) || Boolean(conditions.stormExpectedAt);
  if (!thunderstormExpected) return [];

  const activeSessions = store.surfSessions.filter((session) =>
    session.spotId === spot.id && session.endedAt === null
  );
  const createdAlerts = [];
  for (const session of activeSessions) {
    const alreadyAlerted = store.weatherAlerts.some((alert) =>
      alert.surfSessionId === session.id && alert.type === "thunderstorm"
    );
    if (alreadyAlerted) continue;

    const alert = {
      id: randomUUID(),
      userId: session.userId,
      surfSessionId: session.id,
      spotId: spot.id,
      type: "thunderstorm",
      title: "Orage detecte ou prevu",
      message: `Un orage est detecte ou prevu a ${spot.name}. Les donnees sont des previsions : verifie la situation locale et les consignes officielles.`,
      conditions: {
        weatherCode: conditions.weatherCode ?? null,
        stormExpectedAt: conditions.stormExpectedAt ?? null,
        observedAt: conditions.observedAt ?? null,
        fetchedAt: conditions.fetchedAt ?? createdAt
      },
      createdAt,
      readAt: null
    };
    store.weatherAlerts.push(alert);
    createdAlerts.push(alert);
  }
  return createdAlerts;
}

async function performRefresh() {
  const eligibleSpots = store.spots.filter((spot) =>
    spot.isActive !== false && Number.isFinite(spot.latitude) && Number.isFinite(spot.longitude)
  );
  const skippedSpots = store.spots.filter((spot) =>
    spot.isActive !== false && (!Number.isFinite(spot.latitude) || !Number.isFinite(spot.longitude))
  );
  if (eligibleSpots.length === 0) {
    return { updatedSpots: 0, skippedSpots: skippedSpots.length, alertsCreated: 0 };
  }

  const readings = await fetchOpenMeteoConditions(eligibleSpots);
  const changedSpots = [];
  const createdAlerts = [];
  for (const reading of readings) {
    const spot = store.spots.find((entry) => entry.id === reading.spotId);
    if (!spot) continue;
    spot.conditions = { ...(spot.conditions || {}), ...reading.conditions };
    spot.updatedAt = reading.conditions.fetchedAt;
    changedSpots.push({ spotId: spot.id, name: spot.name, conditions: spot.conditions });
    createdAlerts.push(...createThunderstormAlertsForSpot(spot, reading.conditions, reading.conditions.fetchedAt));
  }

  saveStore();
  for (const update of changedSpots) {
    broadcastWeatherUpdate(update);
  }
  for (const alert of createdAlerts) {
    sendToUser(alert.userId, { type: "surf-safety-alert", alert });
  }

  return {
    updatedSpots: changedSpots.length,
    skippedSpots: skippedSpots.length,
    alertsCreated: createdAlerts.length
  };
}

export function refreshAllSpots() {
  if (!currentRefresh) {
    currentRefresh = performRefresh().finally(() => {
      currentRefresh = null;
    });
  }
  return currentRefresh;
}

export function startWeatherMonitor() {
  const intervalMs = getWeatherRefreshIntervalMs();
  const run = () => {
    refreshAllSpots().catch((error) => {
      console.error(`Actualisation Open-Meteo echouee : ${error.message}`);
    });
  };

  run();
  const timer = setInterval(run, intervalMs);
  timer.unref();
  return timer;
}
