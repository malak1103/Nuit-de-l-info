import { executeTerminalCommand, TERMINAL_HELP } from "./terminal.service.js";

export function help(_req, res) {
  return res.type("text/plain; charset=utf-8").status(200).send(TERMINAL_HELP);
}

export function runCommand(req, res) {
  try {
    const data = executeTerminalCommand(req.body);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return res.status(error.status ?? 500).json({ success: false, message: error.message ?? "Erreur interne." });
  }
}
