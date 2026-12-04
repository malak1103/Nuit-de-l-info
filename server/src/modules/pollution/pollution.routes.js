import { Router } from "express";
import * as controller from "./pollution.controller.js";

const router = Router();
router.post("/", controller.createReport);
router.get("/", controller.listReports);
router.get("/:id", controller.getReport);
router.patch("/:id/status", controller.updateStatus);
router.delete("/:id", controller.deleteReport);

export default router;
