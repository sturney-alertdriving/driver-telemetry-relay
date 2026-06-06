/**
 * Driver Telemetry Realtime Relay
 * --------------------------------
 * Phone logger connects as role=logger and sends telemetry rows.
 * Dashboard connects as role=dashboard and receives those rows live.
 *
 * Render start command:
 *   npm start
 *
 * Render will set process.env.PORT automatically.
 */

const express = require("express");
const http = require("http");
const WebSocket = require("ws");
const crypto = require("crypto");

const PORT = process.env.PORT || 8787;

const app = express();
app.use(express.json({ limit: "1mb" }));

app.get("/", (req, res) => {
  res.type("text/plain").send(
`Driver Telemetry Realtime Relay is running.

Use this WebSocket URL in the logger and dashboard:
  wss://${req.headers.host}

Both pages must use the same Room ID.
`
  );
});

app.get("/health", (req, res) => {
  res.json({
    ok: true,
    clients: wss.clients.size,
    rooms: [...rooms.entries()].map(([room, set]) => ({
      room,
      clients: set.size,
      loggers: [...set].filter(c => c.role === "logger").length,
      dashboards: [...set].filter(c => c.role === "dashboard").length
    })),
    serverTime: new Date().toISOString()
  });
});

const server = http.createServer(app);
const wss = new WebSocket.Server({ server });
const rooms = new Map();

function send(ws, msg) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function joinRoom(ws, room) {
  ws.room = room || "default";
  if (!rooms.has(ws.room)) rooms.set(ws.room, new Set());
  rooms.get(ws.room).add(ws);
}

function leaveRoom(ws) {
  if (!ws.room || !rooms.has(ws.room)) return;
  rooms.get(ws.room).delete(ws);
  if (rooms.get(ws.room).size === 0) rooms.delete(ws.room);
}

function broadcastToDashboards(sourceWs, payload) {
  const peers = rooms.get(sourceWs.room || "default");
  if (!peers) return;
  for (const peer of peers) {
    if (peer !== sourceWs && peer.role === "dashboard") send(peer, payload);
  }
}

wss.on("connection", (ws) => {
  ws.id = crypto.randomUUID();
  ws.role = "unknown";
  joinRoom(ws, "default");

  send(ws, {
    type: "hello",
    clientId: ws.id,
    serverTime: new Date().toISOString(),
    message: "Connected to Driver Telemetry Realtime Relay"
  });

  ws.on("message", (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      send(ws, { type: "error", message: "Invalid JSON" });
      return;
    }

    if (msg.type === "join") {
      leaveRoom(ws);
      ws.role = msg.role || "unknown";
      joinRoom(ws, msg.room || "default");

      send(ws, {
        type: "joined",
        room: ws.room,
        role: ws.role,
        clientId: ws.id,
        serverTime: new Date().toISOString()
      });

      if (ws.role === "logger") {
        for (const peer of rooms.get(ws.room) || []) {
          if (peer !== ws && peer.role === "dashboard") {
            send(peer, {
              type: "logger_status",
              status: "online",
              loggerId: msg.loggerId || "unknown",
              room: ws.room,
              serverTime: new Date().toISOString()
            });
          }
        }
      }
      return;
    }

    if (msg.type === "telemetry") {
      const packet = {
        type: "telemetry",
        room: ws.room || "default",
        serverTime: new Date().toISOString(),
        loggerClientId: ws.id,
        row: msg.row || msg
      };
      broadcastToDashboards(ws, packet);
      send(ws, { type: "ack", seq: msg.seq ?? null, serverTime: packet.serverTime });
      return;
    }

    if (msg.type === "trip_start" || msg.type === "trip_stop" || msg.type === "summary") {
      broadcastToDashboards(ws, {
        ...msg,
        room: ws.room || "default",
        serverTime: new Date().toISOString(),
        loggerClientId: ws.id
      });
      return;
    }

    if (msg.type === "ping") {
      send(ws, { type: "pong", serverTime: new Date().toISOString() });
      return;
    }

    send(ws, { type: "error", message: `Unknown message type: ${msg.type}` });
  });

  ws.on("close", () => {
    const oldRoom = ws.room;
    const oldRole = ws.role;
    leaveRoom(ws);

    if (oldRole === "logger" && rooms.has(oldRoom)) {
      for (const peer of rooms.get(oldRoom)) {
        if (peer.role === "dashboard") {
          send(peer, {
            type: "logger_status",
            status: "offline",
            room: oldRoom,
            serverTime: new Date().toISOString()
          });
        }
      }
    }
  });
});

server.listen(PORT, () => {
  console.log(`Driver Telemetry Realtime Relay listening on port ${PORT}`);
});
