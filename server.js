const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

// Konfigurace
const PORT = process.env.PORT || 3000;
const MAP_WIDTH = 2000;
const MAP_HEIGHT = 2000;
const BASE_RADIUS = 20;
const TICK_RATE = 60;
const BASE_SPEED = 3;
const MIN_SPEED = 1;
const SPEED_RADIUS_FACTOR = 0.02;
const FOOD_COUNT = 300;
const FOOD_RADIUS = 4;
const PLAYER_GROWTH_PER_FOOD = 0.5;

// Jednoduché uložiště hráčů v paměti
// players[socket.id] = { id, x, y, radius, color, name, score }
const players = {};
// Uložiště vstupů od klienta (pozice myši)
// inputs[socket.id] = { x, y }
const inputs = {};
// Statické jídlo na mapě
// foods[i] = { x, y, radius }
const foods = [];

function spawnFood() {
  return {
    x: Math.random() * MAP_WIDTH,
    y: Math.random() * MAP_HEIGHT,
    radius: FOOD_RADIUS,
  };
}

// Inicializace jídla
for (let i = 0; i < FOOD_COUNT; i += 1) {
  foods.push(spawnFood());
}

// Servírování statických souborů (frontend)
app.use(express.static('public'));

// Socket.io logika
io.on('connection', (socket) => {
  console.log(`Hráč připojen: ${socket.id}`);

  const newPlayer = {
    id: socket.id,
    x: Math.random() * MAP_WIDTH,
    y: Math.random() * MAP_HEIGHT,
    radius: BASE_RADIUS,
    color: getRandomColor(),
    name: '',
    score: 0,
  };

  updatePlayerScore(newPlayer);

  players[socket.id] = newPlayer;

  io.emit('state', {
    players,
    foods,
    leaderboard: buildLeaderboard(),
  });

  // Klient posílá pozici myši na plátně
  socket.on('mouseMove', (data) => {
    if (typeof data !== 'object' || data === null) return;
    const { x, y } = data;
    if (typeof x !== 'number' || typeof y !== 'number') return;
    inputs[socket.id] = { x, y };
  });

  socket.on('setName', (name) => {
    if (typeof name !== 'string') return;
    const trimmed = name.trim().slice(0, 20);
    if (!trimmed) return;
    const player = players[socket.id];
    if (!player) return;
    player.name = trimmed;
  });

  socket.on('disconnect', () => {
    console.log(`Hráč odpojen: ${socket.id}`);
    delete players[socket.id];
    delete inputs[socket.id];

    io.emit('state', {
      players,
      foods,
      leaderboard: buildLeaderboard(),
    });
  });
});

server.listen(PORT, () => {
  console.log(`Server běží na http://localhost:${PORT}`);
});

// Serverový herní loop – aktualizuje pozice hráčů podle myši
setInterval(() => {
  const playerList = Object.values(players);

  // Pohyb podle myši
  playerList.forEach((player) => {
    const input = inputs[player.id];
    if (!input) {
      return;
    }

    const dx = input.x - player.x;
    const dy = input.y - player.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 1) {
      return;
    }

    const speed = getSpeedForPlayer(player);
    const nx = dx / dist;
    const ny = dy / dist;

    player.x += nx * speed;
    player.y += ny * speed;

    // Ořez do hran mapy
    if (player.x < 0) player.x = 0;
    if (player.x > MAP_WIDTH) player.x = MAP_WIDTH;
    if (player.y < 0) player.y = 0;
    if (player.y > MAP_HEIGHT) player.y = MAP_HEIGHT;
  });

  // Detekce kolize hráč – jídlo
  playerList.forEach((player) => {
    for (let i = 0; i < foods.length; i += 1) {
      const food = foods[i];
      const dx = food.x - player.x;
      const dy = food.y - player.y;
      const dist = Math.hypot(dx, dy);

      if (dist < player.radius + food.radius) {
        // Hráč snědl jídlo – trochu vyroste
        player.radius += PLAYER_GROWTH_PER_FOOD;
        updatePlayerScore(player);
        // Jídlo se zrodí jinde
        foods[i] = spawnFood();
      }
    }
  });

  // PvP kolize – hráč požírá hráče
  for (let i = 0; i < playerList.length; i += 1) {
    for (let j = i + 1; j < playerList.length; j += 1) {
      const a = playerList[i];
      const b = playerList[j];

      if (!a || !b) continue;

      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const dist = Math.hypot(dx, dy);

      if (dist === 0) continue;

      let larger = a;
      let smaller = b;

      if (b.radius > a.radius) {
        larger = b;
        smaller = a;
      }

      const ratio = larger.radius / smaller.radius;

      // Podmínka: větší je minimálně o 15 % větší a kruhy se překrývají
      // (překrytí = vzdálenost středů je menší než součet poloměrů)
      if (ratio >= 1.15 && dist < larger.radius + smaller.radius) {
        handlePlayerEat(larger, smaller);
      }
    }
  }

  io.emit('state', {
    players,
    foods,
    leaderboard: buildLeaderboard(),
  });
}, 1000 / TICK_RATE);

function getRandomColor() {
  const colors = ['#ff4757', '#3742fa', '#2ed573', '#ffa502', '#1e90ff', '#e84393', '#00cec9'];
  return colors[Math.floor(Math.random() * colors.length)];
}

function getSpeedForPlayer(player) {
  const slowDown = player.radius * SPEED_RADIUS_FACTOR;
  const speed = BASE_SPEED - slowDown;
  return Math.max(MIN_SPEED, speed);
}

function updatePlayerScore(player) {
  // Skóre podle plochy (větší = víc bodů)
  const area = Math.PI * player.radius * player.radius;
  player.score = Math.round(area);
}

function respawnPlayer(player) {
  player.x = Math.random() * MAP_WIDTH;
  player.y = Math.random() * MAP_HEIGHT;
  player.radius = BASE_RADIUS;
  updatePlayerScore(player);
}

function handlePlayerEat(eater, eaten) {
  // Růst na základě "sloučení" ploch (přibližně zachová plochu)
  const eaterArea = Math.PI * eater.radius * eater.radius;
  const eatenArea = Math.PI * eaten.radius * eaten.radius;
  eater.radius = Math.sqrt((eaterArea + eatenArea) / Math.PI);

  // Respawn menšího jako nové malé kuličky
  respawnPlayer(eaten);
  updatePlayerScore(eater);
}

function buildLeaderboard() {
  return Object.values(players)
    .filter((p) => typeof p.name === 'string' && p.name.trim().length > 0)
    .map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score || 0,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}

