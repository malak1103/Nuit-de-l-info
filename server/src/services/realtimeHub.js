import { WebSocketServer, WebSocket } from "ws";
import { findAuthSession } from "../utils/security.js";
import { store } from "../data/store.js";

const clientsByUser = new Map();
let webSocketServer;

function sendJson(client, payload) {
  if (client.readyState === WebSocket.OPEN) {
    client.send(JSON.stringify(payload));
  }
}

function removeClient(client) {
  if (!client.userId) return;
  const clients = clientsByUser.get(client.userId);
  if (!clients) return;
  clients.delete(client);
  if (clients.size === 0) clientsByUser.delete(client.userId);
}

export function attachRealtimeHub(server) {
  webSocketServer = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  server.on("upgrade", (request, socket, head) => {
    const requestUrl = new URL(request.url, "http://localhost");
    if (requestUrl.pathname !== "/ws") {
      socket.destroy();
      return;
    }
    webSocketServer.handleUpgrade(request, socket, head, (client) => {
      webSocketServer.emit("connection", client, request);
    });
  });

  webSocketServer.on("connection", (client) => {
    const authTimeout = setTimeout(() => client.close(4401, "Authentication required"), 5000);
    client.on("message", (rawMessage) => {
      let payload;
      try {
        payload = JSON.parse(rawMessage.toString());
      } catch {
        sendJson(client, { type: "error", message: "Message JSON invalide." });
        return;
      }

      if (!client.userId) {
        if (payload.type !== "authenticate" || typeof payload.accessToken !== "string") {
          client.close(4401, "Authentication required");
          return;
        }
        const authSession = findAuthSession(payload.accessToken);
        const user = authSession && store.users.find((entry) => entry.id === authSession.userId);
        if (!user || user.status !== "active") {
          client.close(4401, "Invalid or expired token");
          return;
        }

        clearTimeout(authTimeout);
        client.userId = user.id;
        if (!clientsByUser.has(user.id)) clientsByUser.set(user.id, new Set());
        clientsByUser.get(user.id).add(client);
        sendJson(client, { type: "authenticated", userId: user.id });
        return;
      }

      if (payload.type === "ping") {
        sendJson(client, { type: "pong", at: new Date().toISOString() });
      }
    });
    client.on("close", () => {
      clearTimeout(authTimeout);
      removeClient(client);
    });
    client.on("error", () => {
      clearTimeout(authTimeout);
      removeClient(client);
    });
  });

  server.on("close", () => {
    webSocketServer.close();
    clientsByUser.clear();
  });
  return webSocketServer;
}

export function broadcastWeatherUpdate(update) {
  const payload = { type: "weather:update", ...update };
  for (const clients of clientsByUser.values()) {
    for (const client of clients) sendJson(client, payload);
  }
}

export function sendToUser(userId, payload) {
  for (const client of clientsByUser.get(userId) || []) {
    sendJson(client, payload);
  }
}
