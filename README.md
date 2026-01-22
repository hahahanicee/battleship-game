# 🚢 BATTLESHIP // NAVAL COMMAND

A real-time multiplayer Battleship game supporting 2-8 concurrent players.

![Battleship Game](https://img.shields.io/badge/Players-2--8-blue)
![Node.js](https://img.shields.io/badge/Node.js-18+-green)
![Socket.io](https://img.shields.io/badge/Socket.io-4.7-yellow)

## Features

- **2-8 Player Support**: Play with friends in the same game
- **Real-time Multiplayer**: Instant updates via WebSockets
- **Classic Gameplay**: Traditional Battleship rules with a modern twist
- **Naval-Themed UI**: Radar-inspired dark interface with animations
- **Battle Log**: Track all shots and sinkings in real-time
- **Responsive Design**: Works on desktop and mobile

## Quick Start

### Prerequisites

- Node.js 18 or higher
- npm

### Installation

```bash
# Navigate to the project directory
cd battleship

# Install dependencies
npm install

# Start the server
npm start
```

### Play

1. Open `http://localhost:3000` in your browser
2. Create a game and share the 6-character code with friends
3. Or join an existing game with a code

## How to Play

### Lobby Phase
- The host creates a game and receives a unique 6-character code
- Share this code with other players (2-8 total)
- Host clicks "Start Mission" when ready

### Ship Placement Phase
- Click a ship from the list to select it
- Press **R** to rotate between horizontal/vertical
- Click on the grid to place the ship
- Place all 5 ships:
  - Carrier (5 cells)
  - Battleship (4 cells)
  - Cruiser (3 cells)
  - Submarine (3 cells)
  - Destroyer (2 cells)
- Click "Confirm Deployment" when done

### Battle Phase
- Players take turns in order
- On your turn:
  1. Click an enemy's board to select them as target
  2. Click a cell on their grid to fire
- **Hit**: Red explosion marker
- **Miss**: White circle marker
- Sink all of an opponent's ships to eliminate them
- Last player standing wins!

## Game Rules

- Each player has a 10x10 grid
- Ships cannot overlap or extend beyond the grid
- Players take turns firing at opponents' grids
- When all cells of a ship are hit, it sinks
- When all of a player's ships sink, they're eliminated
- Last player with ships remaining wins

## Technical Details

### Architecture

- **Backend**: Node.js + Express + Socket.io
- **Frontend**: Vanilla JavaScript with CSS animations
- **Communication**: Real-time bidirectional WebSocket events

### Project Structure

```
battleship/
├── package.json
├── server.js          # Game server with Socket.io
├── public/
│   └── index.html     # Complete game UI
└── README.md
```

### Socket Events

| Event | Direction | Description |
|-------|-----------|-------------|
| `createGame` | Client → Server | Create new game room |
| `joinGame` | Client → Server | Join existing game |
| `startGame` | Client → Server | Start the game (host only) |
| `placeShip` | Client → Server | Place a ship on grid |
| `confirmPlacement` | Client → Server | Lock in ship positions |
| `fireShot` | Client → Server | Fire at enemy grid |
| `gameState` | Server → Client | Full game state update |
| `shotFired` | Server → Client | Shot result broadcast |

## Customization

### Adjusting Ship Types

Edit the `SHIP_TYPES` array in `server.js`:

```javascript
const SHIP_TYPES = [
  { name: 'Carrier', size: 5, count: 1 },
  { name: 'Battleship', size: 4, count: 1 },
  // Add or modify ships here
];
```

### Changing Grid Size

Modify `GRID_SIZE` in both `server.js` and `index.html`:

```javascript
const GRID_SIZE = 10; // Default is 10x10
```

## Deployment

### Heroku

```bash
# Create Heroku app
heroku create your-battleship-game

# Deploy
git push heroku main
```

### Docker

```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
```

## License

MIT License - Feel free to use and modify!

---

**Enjoy the battle! 🎯**
