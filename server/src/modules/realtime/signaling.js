import { WebSocketServer, WebSocket } from "ws";

const SIGNAL_TYPES = new Set(["offer", "answer", "ice-candidate"]);
const MAX_MESSAGE_BYTES = 16 * 1024;

function sendJson(socket, message) {
  if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
}

export function attachSignaling(httpServer) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws/signaling",
    maxPayload: MAX_MESSAGE_BYTES
  });
  const rooms = new Map();

  wss.on("connection", socket => {
    let joinedRoom = null;

    socket.on("message", raw => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        sendJson(socket, { type: "error", message: "JSON invalide." });
        return;
      }

      if (!message || typeof message !== "object" || typeof message.type !== "string") {
        sendJson(socket, { type: "error", message: "Message invalide." });
        return;
      }

      if (message.type === "join") {
        const room = typeof message.room === "string" ? message.room.trim() : "";
        if (!room || room.length > 100) {
          sendJson(socket, { type: "error", message: "Nom de salon invalide." });
          return;
        }
        if (joinedRoom) {
          const previous = rooms.get(joinedRoom);
          previous?.delete(socket);
          if (previous?.size === 0) rooms.delete(joinedRoom);
        }
        joinedRoom = room;
        if (!rooms.has(room)) rooms.set(room, new Set());
        rooms.get(room).add(socket);
        sendJson(socket, { type: "joined", room });
        return;
      }

      if (!SIGNAL_TYPES.has(message.type)) {
        sendJson(socket, { type: "error", message: "Type de signal inconnu." });
        return;
      }
      if (!joinedRoom || message.room !== joinedRoom) {
        sendJson(socket, { type: "error", message: "Rejoignez d'abord le salon cible." });
        return;
      }

      for (const peer of rooms.get(joinedRoom) ?? []) {
        if (peer !== socket) sendJson(peer, { type: message.type, room: joinedRoom, payload: message.payload });
      }
    });

    socket.on("close", () => {
      if (!joinedRoom) return;
      const members = rooms.get(joinedRoom);
      members?.delete(socket);
      if (members?.size === 0) rooms.delete(joinedRoom);
    });
  });

  return wss;
}
