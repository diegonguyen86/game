const http = require("http");
const os = require("os");
const path = require("path");
const express = require("express");
const QRCode = require("qrcode");
const { Server } = require("socket.io");
const { GameManager } = require("./src/gameManager");

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const addresses = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === "IPv4" && !net.internal) {
        addresses.push(net.address);
      }
    }
  }
  return addresses;
}

function createAppServer({
  hostPin = process.env.HOST_PIN || "1959",
  tickIntervalMs = 1000
} = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: "*" },
    pingInterval: 10000,
    pingTimeout: 20000
  });

  const game = new GameManager();

  app.use(express.json());
  app.use(
    express.static(path.join(__dirname, "public"), {
      etag: false,
      maxAge: 0,
      setHeaders: (res, filePath) => {
        // Cho phép cache nhẹ file âm thanh để điện thoại không tải lại nhiều lần, còn JS/CSS/HTML luôn không cache
        if (/\.(mp3|wav|ogg)$/i.test(filePath)) {
          res.setHeader("Cache-Control", "public, max-age=3600");
        } else {
          res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        }
      }
    })
  );

  function sendNoCacheHtml(res, filename) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
    res.sendFile(path.join(__dirname, "public", filename));
  }

  app.get("/", (_req, res) => sendNoCacheHtml(res, "index.html"));
  app.get("/play", (_req, res) => sendNoCacheHtml(res, "index.html"));
  app.get("/host", (_req, res) => sendNoCacheHtml(res, "host.html"));

  app.get("/health", (_req, res) => {
    res.json({ ok: true, phase: game.phase, players: game.players.size });
  });

  app.get("/api/qr", async (req, res) => {
    const targetUrl = String(req.query.url || "").trim();
    if (!targetUrl || targetUrl.length > 500) {
      return res.status(400).json({ error: "URL không hợp lệ." });
    }
    try {
      const dataUrl = await QRCode.toDataURL(targetUrl, {
        width: 340,
        margin: 2,
        color: { dark: "#0f172a", light: "#ffffff" }
      });
      res.json({ dataUrl });
    } catch {
      res.status(500).json({ error: "Không tạo được mã QR." });
    }
  });

  app.get("/api/network-info", (req, res) => {
    const pin = String(req.headers["x-host-pin"] || req.query.pin || "");
    if (pin !== String(hostPin)) {
      return res.status(403).json({ error: "Sai mã PIN Host." });
    }
    const addr = server.address();
    const port = typeof addr === "object" && addr ? addr.port : 3000;
    res.json({ port, lanIps: getLanAddresses() });
  });

  function broadcastAllStates({ includeQuestions = false } = {}) {
    io.to("host-room").emit("host:state", game.getHostSnapshot());
    io.emit("lobby:preview", game.getLobbyPreview());

    for (const player of game.players.values()) {
      if (!player.socketId) continue;
      const snap = game.getPlayerSnapshot(player.id);
      if (!includeQuestions && snap) {
        snap.keepCurrentQuestion = true;
      }
      io.to(player.socketId).emit("player:state", snap);
    }
  }

  function deliverNotifications(notifications) {
    for (const note of notifications) {
      const target = game.players.get(note.targetId);
      if (target && target.socketId && note.targetNotification) {
        io.to(target.socketId).emit("player:notification", note.targetNotification);
      }
    }
  }

  io.on("connection", (socket) => {
    socket.emit("lobby:preview", game.getLobbyPreview());

    // --- HOST EVENTS ---
    socket.on("host:auth", ({ pin } = {}, cb) => {
      if (String(pin || "").trim() !== String(hostPin)) {
        if (typeof cb === "function") cb({ ok: false, error: "Mã PIN Host không đúng (mặc định: 1959)." });
        return;
      }
      socket.data.isHost = true;
      socket.join("host-room");
      if (typeof cb === "function") {
        cb({ ok: true, state: game.getHostSnapshot() });
      } else {
        socket.emit("host:state", game.getHostSnapshot());
      }
    });

    function requireHost(cb) {
      if (!socket.data.isHost) {
        if (typeof cb === "function") cb({ ok: false, error: "Chưa xác thực quyền Host." });
        return false;
      }
      return true;
    }

    socket.on("host:settings", (payload = {}, cb) => {
      if (!requireHost(cb)) return;
      const res = game.setSettings(payload);
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:rename-team", ({ teamId, name } = {}, cb) => {
      if (!requireHost(cb)) return;
      const res = game.renameTeam(teamId, name);
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:rebalance", (payload = {}, cb) => {
      if (!requireHost(cb)) return;
      const res = game.rebalanceTeams({
        shuffle: true,
        autoFitCount: Boolean(payload?.autoFitCount)
      });
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:move-player", ({ playerId, teamId } = {}, cb) => {
      if (!requireHost(cb)) return;
      const res = game.movePlayerToTeam(playerId, teamId);
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:kick-player", ({ playerId } = {}, cb) => {
      if (!requireHost(cb)) return;
      const target = game.players.get(playerId);
      const targetSocketId = target?.socketId;
      const res = game.kickPlayer(playerId);
      if (res.ok) {
        if (targetSocketId) {
          io.to(targetSocketId).emit("player:kicked", {
            reason: "Host đã mời bạn ra khỏi sảnh chờ."
          });
        }
        broadcastAllStates();
      }
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:add-bots", ({ count } = {}, cb) => {
      if (!requireHost(cb)) return;
      const res = game.addDemoBots(count || 10);
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:clear-bots", (_payload, cb) => {
      if (!requireHost(cb)) return;
      const res = game.clearDemoBots();
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:start", (_payload, cb) => {
      if (!requireHost(cb)) return;
      const res = game.startGame();
      if (res.ok) broadcastAllStates({ includeQuestions: true });
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:pause", (_payload, cb) => {
      if (!requireHost(cb)) return;
      const res = game.pauseGame();
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:resume", (_payload, cb) => {
      if (!requireHost(cb)) return;
      const res = game.resumeGame();
      if (res.ok) broadcastAllStates({ includeQuestions: true });
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:finish", (_payload, cb) => {
      if (!requireHost(cb)) return;
      const res = game.finishGame("manual");
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb(res);
    });

    socket.on("host:reset", (_payload, cb) => {
      if (!requireHost(cb)) return;
      const res = game.resetToLobby();
      if (res.ok) broadcastAllStates({ includeQuestions: true });
      if (typeof cb === "function") cb(res);
    });

    // --- PLAYER EVENTS ---
    socket.on("player:join", ({ playerId, name, teamId, roleId } = {}, cb) => {
      const res = game.joinPlayer({ playerId, name, teamId, roleId, socketId: socket.id });
      if (!res.ok) {
        if (typeof cb === "function") cb(res);
        return;
      }
      socket.data.playerId = res.player.id;
      const snapshot = game.getPlayerSnapshot(res.player.id);
      if (typeof cb === "function") {
        cb({
          ok: true,
          playerId: res.player.id,
          reconnected: res.reconnected,
          state: snapshot
        });
      }
      broadcastAllStates();
    });

    socket.on("player:switch-team", ({ teamId } = {}, cb) => {
      const playerId = socket.data.playerId;
      if (!playerId) {
        if (typeof cb === "function") cb({ ok: false, error: "Chưa vào phòng." });
        return;
      }
      const res = game.switchPlayerTeam(playerId, teamId);
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb({ ...res, state: game.getPlayerSnapshot(playerId) });
    });

    socket.on("player:select-role", ({ roleId } = {}, cb) => {
      const playerId = socket.data.playerId;
      if (!playerId) {
        if (typeof cb === "function") cb({ ok: false, error: "Chưa vào phòng." });
        return;
      }
      const res = game.selectPlayerRole(playerId, roleId);
      if (res.ok) broadcastAllStates();
      if (typeof cb === "function") cb({ ...res, state: game.getPlayerSnapshot(playerId) });
    });

    socket.on("player:sync", (_payload, cb) => {
      const playerId = socket.data.playerId;
      if (!playerId || !game.players.has(playerId)) {
        if (typeof cb === "function") cb({ ok: false, error: "Chưa vào phòng." });
        return;
      }
      if (typeof cb === "function") cb({ ok: true, state: game.getPlayerSnapshot(playerId) });
    });

    socket.on("player:answer", ({ turnId, selectedIndex } = {}, cb) => {
      const playerId = socket.data.playerId;
      if (!playerId) {
        if (typeof cb === "function") cb({ ok: false, error: "Chưa xác định người chơi." });
        return;
      }
      const res = game.submitAnswer({ playerId, turnId, selectedIndex });
      if (typeof cb === "function") {
        cb({ ...res, state: game.getPlayerSnapshot(playerId) });
      }
      if (res.ok) broadcastAllStates();
    });

    socket.on("player:use-skill", ({ skillId, targetId } = {}, cb) => {
      const senderId = socket.data.playerId;
      if (!senderId) {
        if (typeof cb === "function") cb({ ok: false, error: "Chưa xác định người chơi." });
        return;
      }
      const res = game.useSkill({ senderId, skillId, targetId });
      if (res.ok) {
        if (res.targetId && res.targetNotification) {
          const target = game.players.get(res.targetId);
          if (target && target.socketId) {
            // Nếu là hint5050, gửi state cập nhật ngay kèm eliminatedIndices
            if (skillId === "hint5050") {
              const tSnap = game.getPlayerSnapshot(target.id);
              io.to(target.socketId).emit("player:state", tSnap);
            }
            io.to(target.socketId).emit("player:notification", res.targetNotification);
          }
        }
        if (res.batchNotifications) {
          for (const item of res.batchNotifications) {
            const p = game.players.get(item.targetId);
            if (p && p.socketId) {
              io.to(p.socketId).emit("player:notification", item.notification);
            }
          }
        }
        broadcastAllStates();
      }
      if (typeof cb === "function") {
        cb({ ...res, state: game.getPlayerSnapshot(senderId) });
      }
    });

    socket.on("disconnect", () => {
      const disconnected = game.disconnectBySocket(socket.id);
      if (disconnected) {
        io.to("host-room").emit("host:state", game.getHostSnapshot());
      }
    });
  });

  const timer = setInterval(() => {
    const prevPhase = game.phase;
    const { changed, notifications } = game.tick();
    if (notifications.length > 0) {
      deliverNotifications(notifications);
    }
    if (changed || game.phase === "playing") {
      const phaseChanged = prevPhase !== game.phase;
      broadcastAllStates({ includeQuestions: phaseChanged });
    }
  }, tickIntervalMs);

  function close() {
    clearInterval(timer);
    return new Promise((resolve) => {
      io.close(() => {
        server.close(() => resolve());
      });
    });
  }

  return { app, server, io, game, close, hostPin };
}

if (require.main === module) {
  const PORT = Number(process.env.PORT || 3000);
  const { server, hostPin } = createAppServer();
  server.listen(PORT, "0.0.0.0", () => {
    const lanIps = getLanAddresses();
    console.log("==================================================");
    console.log("  CHI VIEN 559 - GAME TUONG TAC MON VNR (1954-1960)");
    console.log("==================================================");
    console.log(`  May chieu (Host)  : http://localhost:${PORT}/host?pin=${hostPin}`);
    console.log(`  Ma PIN Host       : ${hostPin}`);
    console.log(`  Nguoi choi (Local): http://localhost:${PORT}/`);
    if (lanIps.length > 0) {
      lanIps.forEach((ip) => {
        console.log(`  Nguoi choi (LAN)  : http://${ip}:${PORT}/`);
      });
    }
    console.log("==================================================");
  });
}

module.exports = { createAppServer, getLanAddresses };
