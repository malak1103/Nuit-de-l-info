
import "dotenv/config";
import http from "node:http";
import app from "./app.js";
import { attachRealtimeHub } from "./services/realtimeHub.js";
import { startWeatherMonitor } from "./services/weatherMonitor.js";

const PORT = process.env.PORT || 3000;

const server = http.createServer(app);
attachRealtimeHub(server);

server.listen(PORT, () => {
  console.log(`WaveGuard démarré sur http://localhost:${PORT}`);
  startWeatherMonitor();
});
