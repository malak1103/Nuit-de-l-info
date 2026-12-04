import { WebSocket, WebSocketServer } from "ws";

const signalTypes = new Set(["offer", "answer", "ice-candidate"]);

function sendJson(client, payload) {
  if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(payload));
}

function leaveRoom(client, rooms) {
  if (!client.room) return;
  const members = rooms.get(client.room);
  members?.delete(client);
  if (members?.size === 0) rooms.delete(client.room);
  client.room = null;
}

export function attachSignaling(server) {
  const rooms = new Map();
  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on("upgrade", (request, socket, head) => {
    const pathname = new URL(request.url, "http://localhost").pathname;
    if (pathname !== "/ws/signaling") return;
    wss.handleUpgrade(request, socket, head, client => wss.emit("connection", client));
  });

  wss.on("connection", client => {
    client.on("message", raw => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        sendJson(client, { type: "error", message: "Message JSON invalide." });
        return;
      }

      if (message?.type === "join") {
        const room = typeof message.room === "string" ? message.room.trim() : "";
        if (!/^[a-zA-Z0-9._-]{1,80}$/.test(room)) {
          sendJson(client, { type: "error", message: "Nom de salon invalide." });
          return;
        }
        leaveRoom(client, rooms);
        client.room = room;
        if (!rooms.has(room)) rooms.set(room, new Set());
        rooms.get(room).add(client);
        sendJson(client, { type: "joined", room });
        return;
      }

      if (!signalTypes.has(message?.type)) {
        sendJson(client, { type: "error", message: "Type de signal inconnu." });
        return;
      }
      if (!client.room || message.room !== client.room) {
        sendJson(client, { type: "error", message: "Rejoignez d'abord le salon cible." });
        return;
      }

      const payload = { type: message.type, room: client.room, payload: message.payload ?? null };
      for (const peer of rooms.get(client.room) || []) {
        if (peer !== client) sendJson(peer, payload);
      }
    });

    client.on("close", () => leaveRoom(client, rooms));
    client.on("error", () => leaveRoom(client, rooms));
  });

  return wss;
}
