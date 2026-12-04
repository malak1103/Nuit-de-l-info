import { spawn } from "node:child_process";
import { createServer } from "vite";
import { fileURLToPath } from "node:url";

const backend = spawn(process.execPath, ["src/server.js"], {
  cwd: new URL("./server/", import.meta.url),
  env: { ...process.env, PORT: "4000" },
  stdio: "inherit",
});

const frontend = await createServer({
  configFile: fileURLToPath(new URL("./vite.config.js", import.meta.url)),
  server: { host: "0.0.0.0", port: 3000 },
});
await frontend.listen();
frontend.printUrls();

function stop() {
  backend.kill();
  frontend.close();
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
backend.on("exit", (code) => {
  if (code && code !== 0) console.error(`Le backend s'est arrêté (code ${code}).`);
});
