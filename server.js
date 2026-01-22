const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const { v4: uuidv4 } = require('uuid');
const path = require('path');

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

app.use(express.static(path.join(__dirname, 'public')));

// Game state storage
const games = new Map();
const playerSockets = new Map();

// Ship configurations
const SHIP_TYPES = [
  { name: 'Carrier', size: 5, count: 1 },
  { name: 'Battleship', size: 4, count: 1 },
  { name: 'Cruiser', size: 3, count: 1 },
  { name: 'Submarine', size: 3, count: 1 },
  { name: 'Destroyer', size: 2, count: 1 }
];

const GRID_SIZE = 10;

class Game {
  constructor(id, hostId, hostName, maxPlayers) {
    this.id = id;
    this.maxPlayers = Math.min(Math.max(maxPlayers, 2), 8);
    this.players = new Map();
    this.playerOrder = [];
    this.currentTurnIndex = 0;
    this.phase = 'lobby'; // lobby, placement, battle, finished
    this.winner = null;
    this.addPlayer(hostId, hostName, true);
  }

  addPlayer(playerId, playerName, isHost = false) {
    if (this.players.size >= this.maxPlayers) return false;
    
    const colors = [
      '#3b82f6', '#ef4444', '#22c55e', '#f59e0b',
      '#8b5cf6', '#ec4899', '#14b8a6', '#f97316'
    ];
    
    this.players.set(playerId, {
      id: playerId,
      name: playerName,
      isHost,
      color: colors[this.players.size],
      grid: this.createEmptyGrid(),
      ships: [],
      shipsPlaced: false,
      alive: true,
      hits: new Map(), // tracks hits on other players
      receivedShots: [] // tracks shots received
    });
    
    this.playerOrder.push(playerId);
    return true;
  }

  removePlayer(playerId) {
    this.players.delete(playerId);
    this.playerOrder = this.playerOrder.filter(id => id !== playerId);
    
    // Reassign host if needed
    if (this.players.size > 0 && !Array.from(this.players.values()).some(p => p.isHost)) {
      const newHost = this.players.values().next().value;
      newHost.isHost = true;
    }
    
    // Adjust turn index if needed
    if (this.currentTurnIndex >= this.playerOrder.length) {
      this.currentTurnIndex = 0;
    }
  }

  createEmptyGrid() {
    return Array(GRID_SIZE).fill(null).map(() => Array(GRID_SIZE).fill(null));
  }

  placeShip(playerId, ship) {
    const player = this.players.get(playerId);
    if (!player) return { success: false, error: 'Player not found' };
    
    const { x, y, size, horizontal, name } = ship;
    
    // Validate placement
    if (horizontal) {
      if (x + size > GRID_SIZE) return { success: false, error: 'Ship extends beyond grid' };
    } else {
      if (y + size > GRID_SIZE) return { success: false, error: 'Ship extends beyond grid' };
    }
    
    // Check for overlaps
    const cells = [];
    for (let i = 0; i < size; i++) {
      const cellX = horizontal ? x + i : x;
      const cellY = horizontal ? y : y + i;
      
      if (player.grid[cellY][cellX] !== null) {
        return { success: false, error: 'Ships cannot overlap' };
      }
      cells.push({ x: cellX, y: cellY });
    }
    
    // Place the ship
    const shipId = uuidv4();
    cells.forEach(cell => {
      player.grid[cell.y][cell.x] = shipId;
    });
    
    player.ships.push({
      id: shipId,
      name,
      size,
      cells,
      hits: 0,
      sunk: false
    });
    
    return { success: true, shipId };
  }

  clearShips(playerId) {
    const player = this.players.get(playerId);
    if (!player) return;
    
    player.grid = this.createEmptyGrid();
    player.ships = [];
    player.shipsPlaced = false;
  }

  confirmPlacement(playerId) {
    const player = this.players.get(playerId);
    if (!player) return false;
    
    const requiredShips = SHIP_TYPES.reduce((sum, ship) => sum + ship.count, 0);
    if (player.ships.length !== requiredShips) return false;
    
    player.shipsPlaced = true;
    
    // Check if all players are ready
    const allReady = Array.from(this.players.values()).every(p => p.shipsPlaced);
    if (allReady && this.players.size >= 2) {
      this.phase = 'battle';
      this.currentTurnIndex = 0;
    }
    
    return true;
  }

  getCurrentTurnPlayer() {
    if (this.phase !== 'battle') return null;
    return this.playerOrder[this.currentTurnIndex];
  }

  fireShot(attackerId, targetId, x, y) {
    if (this.phase !== 'battle') {
      return { success: false, error: 'Game not in battle phase' };
    }
    
    if (this.getCurrentTurnPlayer() !== attackerId) {
      return { success: false, error: 'Not your turn' };
    }
    
    if (attackerId === targetId) {
      return { success: false, error: 'Cannot attack yourself' };
    }
    
    const attacker = this.players.get(attackerId);
    const target = this.players.get(targetId);
    
    if (!attacker || !target) {
      return { success: false, error: 'Player not found' };
    }
    
    if (!target.alive) {
      return { success: false, error: 'Target already eliminated' };
    }
    
    // Initialize hits tracking for this target
    if (!attacker.hits.has(targetId)) {
      attacker.hits.set(targetId, this.createEmptyGrid());
    }
    
    const hitsGrid = attacker.hits.get(targetId);
    
    // Check if already fired here
    if (hitsGrid[y][x] !== null) {
      return { success: false, error: 'Already fired at this location' };
    }
    
    const shipId = target.grid[y][x];
    let result = { hit: false, sunk: false, shipName: null, eliminated: false };
    
    if (shipId) {
      result.hit = true;
      hitsGrid[y][x] = 'hit';
      
      // Find and update the ship
      const ship = target.ships.find(s => s.id === shipId);
      if (ship) {
        ship.hits++;
        if (ship.hits >= ship.size) {
          ship.sunk = true;
          result.sunk = true;
          result.shipName = ship.name;
        }
      }
      
      // Check if target is eliminated
      const allSunk = target.ships.every(s => s.sunk);
      if (allSunk) {
        target.alive = false;
        result.eliminated = true;
        
        // Check for winner
        const alivePlayers = Array.from(this.players.values()).filter(p => p.alive);
        if (alivePlayers.length === 1) {
          this.phase = 'finished';
          this.winner = alivePlayers[0].id;
          result.gameOver = true;
          result.winnerId = this.winner;
          result.winnerName = alivePlayers[0].name;
        }
      }
    } else {
      hitsGrid[y][x] = 'miss';
    }
    
    // Record received shot for target
    target.receivedShots.push({ x, y, attackerId, hit: result.hit });
    
    // Move to next turn (skip eliminated players)
    this.advanceTurn();
    
    return { 
      success: true, 
      ...result,
      nextTurn: this.getCurrentTurnPlayer()
    };
  }

  advanceTurn() {
    const alivePlayers = this.playerOrder.filter(id => {
      const player = this.players.get(id);
      return player && player.alive;
    });
    
    if (alivePlayers.length <= 1) return;
    
    let nextIndex = (this.currentTurnIndex + 1) % this.playerOrder.length;
    let attempts = 0;
    
    while (attempts < this.playerOrder.length) {
      const nextPlayerId = this.playerOrder[nextIndex];
      const nextPlayer = this.players.get(nextPlayerId);
      
      if (nextPlayer && nextPlayer.alive) {
        this.currentTurnIndex = nextIndex;
        return;
      }
      
      nextIndex = (nextIndex + 1) % this.playerOrder.length;
      attempts++;
    }
  }

  getState(forPlayerId) {
    const players = Array.from(this.players.values()).map(p => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      color: p.color,
      shipsPlaced: p.shipsPlaced,
      alive: p.alive,
      shipCount: p.ships.length,
      shipsRemaining: p.ships.filter(s => !s.sunk).length
    }));

    const currentPlayer = this.players.get(forPlayerId);
    
    return {
      id: this.id,
      phase: this.phase,
      maxPlayers: this.maxPlayers,
      players,
      currentTurn: this.getCurrentTurnPlayer(),
      winner: this.winner,
      winnerName: this.winner ? this.players.get(this.winner)?.name : null,
      myGrid: currentPlayer?.grid || null,
      myShips: currentPlayer?.ships || [],
      myHits: currentPlayer ? Object.fromEntries(currentPlayer.hits) : {},
      receivedShots: currentPlayer?.receivedShots || []
    };
  }
}

// Socket.io event handlers
io.on('connection', (socket) => {
  console.log('Player connected:', socket.id);

  socket.on('createGame', ({ playerName, maxPlayers }) => {
    const gameId = uuidv4().substring(0, 6).toUpperCase();
    const game = new Game(gameId, socket.id, playerName, maxPlayers);
    games.set(gameId, game);
    playerSockets.set(socket.id, gameId);
    
    socket.join(gameId);
    socket.emit('gameCreated', { gameId, playerId: socket.id });
    socket.emit('gameState', game.getState(socket.id));
    
    console.log(`Game ${gameId} created by ${playerName}`);
  });

  socket.on('joinGame', ({ gameId, playerName }) => {
    const game = games.get(gameId.toUpperCase());
    
    if (!game) {
      socket.emit('error', { message: 'Game not found' });
      return;
    }
    
    if (game.phase !== 'lobby') {
      socket.emit('error', { message: 'Game already in progress' });
      return;
    }
    
    if (game.players.size >= game.maxPlayers) {
      socket.emit('error', { message: 'Game is full' });
      return;
    }
    
    game.addPlayer(socket.id, playerName);
    playerSockets.set(socket.id, gameId.toUpperCase());
    
    socket.join(gameId.toUpperCase());
    socket.emit('gameJoined', { gameId: gameId.toUpperCase(), playerId: socket.id });
    
    // Notify all players
    game.players.forEach((player, playerId) => {
      io.to(playerId).emit('gameState', game.getState(playerId));
    });
    
    console.log(`${playerName} joined game ${gameId}`);
  });

  socket.on('startGame', () => {
    const gameId = playerSockets.get(socket.id);
    const game = games.get(gameId);
    
    if (!game) return;
    
    const player = game.players.get(socket.id);
    if (!player?.isHost) {
      socket.emit('error', { message: 'Only the host can start the game' });
      return;
    }
    
    if (game.players.size < 2) {
      socket.emit('error', { message: 'Need at least 2 players to start' });
      return;
    }
    
    game.phase = 'placement';
    
    game.players.forEach((player, playerId) => {
      io.to(playerId).emit('gameState', game.getState(playerId));
    });
  });

  socket.on('placeShip', (shipData) => {
    const gameId = playerSockets.get(socket.id);
    const game = games.get(gameId);
    
    if (!game || game.phase !== 'placement') return;
    
    const result = game.placeShip(socket.id, shipData);
    
    if (result.success) {
      socket.emit('gameState', game.getState(socket.id));
    } else {
      socket.emit('error', { message: result.error });
    }
  });

  socket.on('clearShips', () => {
    const gameId = playerSockets.get(socket.id);
    const game = games.get(gameId);
    
    if (!game || game.phase !== 'placement') return;
    
    game.clearShips(socket.id);
    socket.emit('gameState', game.getState(socket.id));
  });

  socket.on('confirmPlacement', () => {
    const gameId = playerSockets.get(socket.id);
    const game = games.get(gameId);
    
    if (!game || game.phase !== 'placement') return;
    
    const success = game.confirmPlacement(socket.id);
    
    if (success) {
      game.players.forEach((player, playerId) => {
        io.to(playerId).emit('gameState', game.getState(playerId));
      });
    } else {
      socket.emit('error', { message: 'Please place all ships before confirming' });
    }
  });

  socket.on('fireShot', ({ targetId, x, y }) => {
    const gameId = playerSockets.get(socket.id);
    const game = games.get(gameId);
    
    if (!game) return;
    
    const result = game.fireShot(socket.id, targetId, x, y);
    
    if (result.success) {
      // Notify all players
      game.players.forEach((player, playerId) => {
        io.to(playerId).emit('shotFired', {
          attackerId: socket.id,
          targetId,
          x,
          y,
          hit: result.hit,
          sunk: result.sunk,
          shipName: result.shipName,
          eliminated: result.eliminated,
          gameOver: result.gameOver,
          winnerId: result.winnerId,
          winnerName: result.winnerName
        });
        io.to(playerId).emit('gameState', game.getState(playerId));
      });
    } else {
      socket.emit('error', { message: result.error });
    }
  });

  socket.on('getShipTypes', () => {
    socket.emit('shipTypes', SHIP_TYPES);
  });

  socket.on('disconnect', () => {
    const gameId = playerSockets.get(socket.id);
    
    if (gameId) {
      const game = games.get(gameId);
      
      if (game) {
        const player = game.players.get(socket.id);
        const playerName = player?.name || 'Unknown';
        
        game.removePlayer(socket.id);
        
        if (game.players.size === 0) {
          games.delete(gameId);
          console.log(`Game ${gameId} deleted (no players)`);
        } else {
          // Notify remaining players
          game.players.forEach((player, playerId) => {
            io.to(playerId).emit('playerLeft', { playerName });
            io.to(playerId).emit('gameState', game.getState(playerId));
          });
        }
      }
      
      playerSockets.delete(socket.id);
    }
    
    console.log('Player disconnected:', socket.id);
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, () => {
  console.log(`Battleship server running on http://localhost:${PORT}`);
});
