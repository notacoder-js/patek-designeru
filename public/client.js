const socket = io();

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const nameInput = document.getElementById('nameInput');
const playButton = document.getElementById('playButton');
const startScreen = document.getElementById('startScreen');
const myScoreEl = document.getElementById('myScore');
const leaderboardList = document.getElementById('leaderboardList');

let players = {};
let foods = [];
let leaderboard = [];
let hasJoined = false;

// Aktuální pozice kamery (ve světových souřadnicích)
let cameraX = 0;
let cameraY = 0;

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// Posílání pozice myši na server
canvas.addEventListener('mousemove', (event) => {
  const rect = canvas.getBoundingClientRect();
  const screenX = event.clientX - rect.left;
  const screenY = event.clientY - rect.top;

  // Přepočet z obrazovkových souřadnic na světové
  const worldX = screenX + cameraX;
  const worldY = screenY + cameraY;

  socket.emit('mouseMove', { x: worldX, y: worldY });
});

socket.on('state', (data) => {
  players = data.players || {};
  foods = data.foods || [];
  leaderboard = data.leaderboard || [];
  renderLeaderboard();
});

function renderLeaderboard() {
  if (!leaderboardList) return;
  leaderboardList.innerHTML = '';
  leaderboard.forEach((entry, index) => {
    const li = document.createElement('li');
    const rank = index + 1;
    const name = entry.name || 'Bezejmenný';
    const score = entry.score || 0;
    const isMe = entry.id === socket.id;
    li.textContent = `${rank}. ${name}`;
    const scoreSpan = document.createElement('span');
    scoreSpan.textContent = score;
    if (isMe) {
      li.style.fontWeight = 'bold';
    }
    li.appendChild(scoreSpan);
    leaderboardList.appendChild(li);
  });
}

function joinGame() {
  let name = nameInput.value.trim();
  if (!name) {
    name = 'Bezejmenný';
  }
  socket.emit('setName', name);
  startScreen.style.display = 'none';
  hasJoined = true;
}

playButton.addEventListener('click', () => {
  joinGame();
});

nameInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') {
    joinGame();
  }
});

function getLocalPlayer() {
  return players[socket.id];
}

function worldToScreen(x, y, cameraX, cameraY) {
  return {
    x: x - cameraX,
    y: y - cameraY,
  };
}

function drawFood(food, cameraX, cameraY) {
  const screenPos = worldToScreen(food.x, food.y, cameraX, cameraY);
  ctx.beginPath();
  ctx.arc(screenPos.x, screenPos.y, food.radius, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.closePath();
}

function drawPlayer(player, cameraX, cameraY) {
  const screenPos = worldToScreen(player.x, player.y, cameraX, cameraY);
  ctx.beginPath();
  ctx.arc(screenPos.x, screenPos.y, player.radius, 0, Math.PI * 2);
  ctx.fillStyle = player.color || '#ffffff';
  ctx.fill();
  ctx.closePath();

  if (player.name) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '14px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(player.name, screenPos.x, screenPos.y - player.radius - 8);
  }
}

function gameLoop() {
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const me = getLocalPlayer();

  if (me) {
    // Kamera je centrovaná na hráče
    cameraX = me.x - canvas.width / 2;
    cameraY = me.y - canvas.height / 2;

    if (myScoreEl) {
      const score = typeof me.score === 'number' ? me.score : 0;
      myScoreEl.textContent = `Skóre: ${score}`;
    }
  }

  // Nejdřív jídlo, pak hráči (aby byli „nad“)
  foods.forEach((food) => {
    drawFood(food, cameraX, cameraY);
  });

  Object.values(players).forEach((player) => {
    drawPlayer(player, cameraX, cameraY);
  });

  requestAnimationFrame(gameLoop);
}

gameLoop();

