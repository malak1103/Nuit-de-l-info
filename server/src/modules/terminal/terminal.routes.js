import { Router } from "express";
import * as controller from "./terminal.controller.js";

const router = Router();
router.get("/help", controller.help);
router.post("/commands", controller.runCommand);

export default router;
