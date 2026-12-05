const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: "*" }
});

app.use(express.static("public"));

const rooms = new Map();

function makeCode() {
  let code;
  do {
    code = String(100000 + crypto.randomInt(900000));
  } while (rooms.has(code));
  return code;
}

function publicPlayers(room) {
  return [...room.players.values()];
}

function sendRoom(room) {
  io.to(room.code).emit("room-state", {
    code: room.code,
    players: publicPlayers(room),
    fruits: room.fruits
  });
}

io.on("connection", socket => {
  socket.on("create-room", name => {
    const code = makeCode();
    const room = {
      code,
      players: new Map(),
      fruits: [
        { id: "f1", x: 4, y: 2, z: -4, eaten: false },
        { id: "f2", x: -5, y: 3, z: 2, eaten: false },
        { id: "f3", x: 7, y: 4, z: 5, eaten: false },
        { id: "f4", x: -3, y: 2, z: -7, eaten: false }
      ]
    };

    rooms.set(code, room);
    joinRoom(socket, room, name);
  });

  socket.on("join-room", data => {
    const code = String(data?.code || "").trim();
    const room = rooms.get(code);

    if (!room) {
      socket.emit("game-error", "اتاق پیدا نشد!");
      return;
    }

    if (room.players.size >= 2) {
      socket.emit("game-error", "اتاق پر است!");
      return;
    }

    joinRoom(socket, room, data.name);
  });

  socket.on("player-move", data => {
    const room = rooms.get(socket.roomCode);
    if (!room || !room.players.has(socket.id)) return;

    const player = room.players.get(socket.id);

    for (const key of ["x", "y", "z", "rotation"]) {
      if (Number.isFinite(data?.[key])) {
        player[key] = Math.max(-100, Math.min(100, data[key]));
      }
    }

    if (typeof data?.flying === "boolean") {
      player.flying = data.flying;
    }

    socket.to(room.code).emit("player-moved", player);
  });

  socket.on("eat-fruit", id => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    const fruit = room.fruits.find(f => f.id === id && !f.eaten);
    if (!fruit) return;

    fruit.eaten = true;
    const player = room.players.get(socket.id);
    if (player) player.score++;

    sendRoom(room);
  });

  socket.on("peck", () => {
    const room = rooms.get(socket.roomCode);
    if (room) socket.to(room.code).emit("peck-effect");
  });

  socket.on("disconnect", () => {
    const room = rooms.get(socket.roomCode);
    if (!room) return;

    room.players.delete(socket.id);

    if (room.players.size === 0) {
      rooms.delete(room.code);
    } else {
      sendRoom(room);
    }
  });
});

function joinRoom(socket, room, name) {
  const player = {
    id: socket.id,
    name: String(name || "طوطی").slice(0, 18),
    x: room.players.size === 0 ? -2 : 2,
    y: 1,
    z: 0,
    rotation: 0,
    flying: false,
    score: 0
  };

  room.players.set(socket.id, player);
  socket.join(room.code);
  socket.roomCode = room.code;

  socket.emit("joined-room", {
    code: room.code,
    playerId: socket.id
  });

  sendRoom(room);
}

app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    game: "PARROT WORLD",
    rooms: rooms.size
  });
});

app.get("/api/status", (req, res) => {
  res.json({
    game: "PARROT WORLD",
    onlineRooms: rooms.size,
    players: [...rooms.values()].reduce(
      (sum, room) => sum + room.players.size, 0
    )
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, "0.0.0.0", () => {
  console.log(`PARROT WORLD running on port ${PORT}`);
});
