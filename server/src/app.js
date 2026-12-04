import express from "express";
import cors from "cors";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import authRoutes from "./routes/authRoutes.js";
import userRoutes from "./routes/userRoutes.js";
import surfSessionRoutes from "./routes/surfSessionRoutes.js";
import spotRoutes from "./routes/spotRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import notificationRoutes from "./routes/notificationRoutes.js";
import reportRoutes from "./routes/reportRoutes.js";
import pollutionRoutes from "./modules/pollution/pollution.routes.js";
import terminalRoutes from "./modules/terminal/terminal.routes.js";
import siteRoutes from "./modules/site/site.routes.js";

const app = express();
const here = fileURLToPath(new URL(".", import.meta.url));
const projectRoot = resolve(here, "../..");
const clientBuild = resolve(projectRoot, "client/dist");
const dashboardBuild = resolve(projectRoot, "dist");

app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use((req, _res, next) => {
  req.body ??= {};
  next();
});

app.get("/api/health", (_req, res) => {
  res.json({ success: true, message: "WaveGuard API fonctionne correctement." });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/sessions", surfSessionRoutes);
app.use("/api/spots", spotRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/pollution", pollutionRoutes);
app.use("/api/terminal", terminalRoutes);

app.use("/dashboard", express.static(dashboardBuild));
app.get("/dashboard", (_req, res) => res.redirect(301, "/dashboard/"));
app.use(express.static(clientBuild, { index: false }));
app.use("/", siteRoutes);

app.use((req, res) => {
  res.status(404).json({ success: false, message: "Route introuvable." });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Corps JSON invalide. Vérifiez les guillemets et les virgules." });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Corps de requête trop volumineux." });
  }
  const status = error.status || (error instanceof SyntaxError ? 400 : 500);
  const message = status === 500 ? "Une erreur interne est survenue." : error.message;
  res.status(status).json({ success: false, message });
});

export default app;
