# DREAMBOUND

Browser-based dream-themed push-your-luck board game. Built with HTML/CSS/JavaScript, Node.js, Express and Socket.IO. Supports solo play and multiplayer rooms for 2–5 players.

## Run locally

```bash
npm install
npm start
```

Open http://localhost:3000.

## Deploy to Render

1. Upload the contents of this `dreambound` folder to a GitHub repository.
2. In Render choose **New → Web Service** and connect the repository.
3. Runtime: **Node**.
4. Build command: `npm install`
5. Start command: `npm start`
6. Deploy. Render provides the public URL.

Health endpoint: `/health`.

## Card systems (important)

The game has two separate card systems:

- **Three permanent action cards:** `Pomjeranje`, `Izvlačenje`, `Sati`. Each player owns all three for the entire game and places them into slots 1, 2 and 3 every round. Actions resolve in slot order.
- **Personal draw deck:** 50 Movement cards and 25 Nightmare cards per player. Each player draws five cards at setup. Movement cards stay in hand until played by the permanent Movement action. Nightmare cards are discarded immediately and summon the shared Nightmare if one is not already on the board.

Action values:

| Slot | Pomjeranje | Izvlačenje | Sati |
|---|---|---|---|
| 1 | Play 0 movement cards | Draw 1, discard 1 | +1 |
| 2 | Play 1 movement card | Draw 1 | +3 |
| 3 | Play 2 movement cards | Draw 2, discard 1 | +7 |

## Implemented systems

- Solo room and multiplayer room codes, 2–5 players.
- Server-authoritative game state over Socket.IO.
- Permanent action-card placement and ordered round resolution.
- Separate personal 75-card decks, five-card starting hand, discard pile reshuffle.
- Movement cards: 45 standard cards (values 1, 2 and 3) plus 5 special movement cards (three Moon Leaps worth 4 and two Star Surges worth 5).
- Clock movement, fence crossings, unbanked SAN, banking by retiring, and 40-space Awakening race.
- Shared Nightmare movement, hit counter and third-hit elimination.
- Clock spending, special-card purchase and a two-special-card limit.
- Mobile-responsive interface and in-game rules.

## Rules interpretations / items still needing confirmation

These are explicit prototype interpretations, not hidden assumptions:

1. Fence-crossing SAN rewards use the ladder `1, 2, 4, 7, 11, 16, 22, 30`, then remain capped at 30 per crossing. The player's progress marker advances one space per crossing (two with the Double Dream special). Being caught resets both unbanked SAN and the SAN progress/crossing sequence to the start; banked SAN remains safe.
2. The fourth Nightmare type is labelled `W` and currently behaves like the standard 2-or-3-space Nightmare because its special ability was not specified.
3. Nightmare Y moves 3 or 4 spaces; Nightmare Z removes 1 unbanked SAN from every active player on a 3-space move; Nightmare X spares the lowest-unbanked-SAN player the first time it reaches a player.
4. When a draw would exceed the hand limit, the player can preselect an overflow discard; if none is selected, the oldest card is discarded automatically. The explicit discard for action slots 1 and 3 is chosen by the player before drawing.
5. The five special movement cards currently provide stronger movement values (4 or 5) rather than additional rules text.
6. The 24-clock SAN/awakening purchase and the special-card effects are prototype implementations and need playtesting for balance.

This is a playable prototype. Test the round flow and multiplayer synchronization before treating the rules as final.
