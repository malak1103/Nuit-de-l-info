
import http from "node:http";
import dotenv from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

dotenv.config({ path: resolve(dirname(fileURLToPath(import.meta.url)), "../.env") });

const [{ default: app }, { attachRealtimeHub }, { startWeatherMonitor }] = await Promise.all([
  import("./app.js"),
  import("./services/realtimeHub.js"),
  import("./services/weatherMonitor.js")
]);
const { attachSignaling } = await import("./modules/realtime/signaling.js");

const PORT = process.env.PORT || 3000;

const server = http.createServer(app);
attachRealtimeHub(server);
attachSignaling(server);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`WaveGuard démarré sur http://localhost:${PORT}`);
  startWeatherMonitor();
});
