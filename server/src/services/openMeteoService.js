const WEATHER_ENDPOINT = "https://api.open-meteo.com/v1/forecast";
const MARINE_ENDPOINT = "https://marine-api.open-meteo.com/v1/marine";
const BATCH_SIZE = 25;
const REQUEST_TIMEOUT_MS = 15_000;
const WEATHER_CODES_WITH_THUNDERSTORMS = new Set([95, 96, 97, 99]);

export function isThunderstormCode(code) {
  return WEATHER_CODES_WITH_THUNDERSTORMS.has(Number(code));
}

async function fetchJson(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const payload = await response.json();
  if (!response.ok || payload.error) {
    throw new Error(payload.reason || `Open-Meteo a repondu avec le statut ${response.status}.`);
  }
  return payload;
}

function locationsFrom(payload, expectedCount) {
  const locations = Array.isArray(payload) ? payload : [payload];
  if (locations.length !== expectedCount) {
    throw new Error("Open-Meteo a retourne un nombre inattendu de spots.");
  }
  return locations;
}

function stormTimeWithinTwoHours(hourly, currentTime) {
  if (!hourly?.time || !hourly?.weather_code) return null;
  const now = Date.parse(currentTime) || Date.now();
  const horizon = now + 2 * 60 * 60 * 1000;
  for (let index = 0; index < hourly.time.length; index += 1) {
    const time = Date.parse(hourly.time[index]);
    if (time >= now && time <= horizon && isThunderstormCode(hourly.weather_code[index])) {
      return new Date(time).toISOString();
    }
  }
  return null;
}

function coordinatesQuery(spots) {
  return {
    latitude: spots.map((spot) => spot.latitude).join(","),
    longitude: spots.map((spot) => spot.longitude).join(",")
  };
}

function buildUrl(endpoint, params) {
  const query = new URLSearchParams(params);
  return `${endpoint}?${query.toString()}`;
}

export async function fetchOpenMeteoConditions(spots) {
  const readings = [];
  for (let offset = 0; offset < spots.length; offset += BATCH_SIZE) {
    const batch = spots.slice(offset, offset + BATCH_SIZE);
    const coordinates = coordinatesQuery(batch);
    const weatherUrl = buildUrl(WEATHER_ENDPOINT, {
      ...coordinates,
      current: "weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
      hourly: "weather_code",
      forecast_hours: "3",
      wind_speed_unit: "kmh",
      timezone: "auto"
    });
    const marineUrl = buildUrl(MARINE_ENDPOINT, {
      ...coordinates,
      current: "wave_height,wave_direction,wave_period,sea_level_height_msl,sea_surface_temperature",
      cell_selection: "sea",
      timezone: "auto"
    });
    const [weatherPayload, marinePayload] = await Promise.all([
      fetchJson(weatherUrl),
      fetchJson(marineUrl)
    ]);
    const weatherLocations = locationsFrom(weatherPayload, batch.length);
    const marineLocations = locationsFrom(marinePayload, batch.length);

    for (let index = 0; index < batch.length; index += 1) {
      const currentWeather = weatherLocations[index].current;
      const currentMarine = marineLocations[index].current;
      if (!currentWeather || !currentMarine) {
        throw new Error(`Open-Meteo n'a pas fourni les conditions actuelles pour ${batch[index].name}.`);
      }

      const fetchedAt = new Date().toISOString();
      readings.push({
        spotId: batch[index].id,
        conditions: {
          source: "open-meteo",
          weatherCode: currentWeather.weather_code ?? null,
          windSpeedKmh: currentWeather.wind_speed_10m ?? null,
          windDirectionDegrees: currentWeather.wind_direction_10m ?? null,
          windGustKmh: currentWeather.wind_gusts_10m ?? null,
          waveHeightMeters: currentMarine.wave_height ?? null,
          waveDirectionDegrees: currentMarine.wave_direction ?? null,
          wavePeriodSeconds: currentMarine.wave_period ?? null,
          seaLevelHeightMetersMsl: currentMarine.sea_level_height_msl ?? null,
          seaSurfaceTemperatureCelsius: currentMarine.sea_surface_temperature ?? null,
          observedAt: currentMarine.time || currentWeather.time || fetchedAt,
          fetchedAt,
          stormExpectedAt: stormTimeWithinTwoHours(weatherLocations[index].hourly, currentWeather.time)
        }
      });
    }
  }
  return readings;
}
