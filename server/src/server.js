
import "dotenv/config";
import http from "node:http";
import app from "./app.js";
import { attachSignaling } from "./modules/realtime/signaling.js";

const PORT = process.env.PORT || 3000;

const server = http.createServer(app);
attachSignaling(server);

server.listen(PORT, () => {
  console.log(`WaveGuard démarré sur http://localhost:${PORT}`);
});
