# DREAMBOUND

A browser-based multiplayer dream-themed push-your-luck board game.

## Run locally

```bash
npm install
npm start
```

Open http://localhost:3000. Multiplayer rooms use Socket.IO.

## Deploy to Render

1. Push this folder to a GitHub repository.
2. In Render choose **New → Web Service** and connect the repository.
3. Runtime: **Node**.
4. Build command: `npm install`
5. Start command: `npm start`
6. Deploy. Render provides the public URL.

Health endpoint: `/health`.

## Notes on this first playable build

- Solo mode uses the same server-backed game engine and creates a private one-player room.
- Multiplayer supports 2–5 players.
- The three action slots are selected and submitted individually; the server resolves the round once every active player has submitted three actions.
- Current implementation is a playable foundation. Several design details from the initial rules are intentionally simplified: special-card effects, exact clock/fence progression and advanced nightmare abilities need a dedicated balancing pass. See the in-game rules for the currently implemented actions.
