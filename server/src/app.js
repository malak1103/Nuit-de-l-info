import express from "express";
import cors from "cors";
import { resolve } from "node:path";
import pollutionRoutes from "./modules/pollution/pollution.routes.js";
import terminalRoutes from "./modules/terminal/terminal.routes.js";
import siteRoutes from "./modules/site/site.routes.js";

const app = express();

app.use(cors());
app.use(express.urlencoded({ extended: false, limit: "10kb" }));
app.use(express.json());

// En production, Express sert aussi le build React ; Vite le sert en développement.
app.use(express.static(resolve(process.cwd(), "dist")));

app.use("/api/pollution", pollutionRoutes);
app.use("/api/terminal", terminalRoutes);
app.use("/", siteRoutes);

app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "WaveGuard API fonctionne correctement."
  });
});

// Renvoie aussi les erreurs du parseur JSON au format de l'API, plutôt qu'une page HTML Express.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error?.type === "entity.parse.failed") {
    return res.status(400).json({ success: false, message: "Corps JSON invalide. Vérifiez les guillemets et les virgules." });
  }
  if (error?.type === "entity.too.large") {
    return res.status(413).json({ success: false, message: "Corps de requête trop volumineux." });
  }

  return res.status(500).json({ success: false, message: "Erreur interne du serveur." });
});

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route introuvable."
  });
});

export default app;
