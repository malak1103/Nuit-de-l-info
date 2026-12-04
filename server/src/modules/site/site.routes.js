import { Router } from "express";
import { createSiteReport, getPage } from "./site.controller.js";

const router = Router();
router.get(["/", "/spots", "/pollution", "/stats"], getPage);
router.post("/pollution", createSiteReport);

export default router;
