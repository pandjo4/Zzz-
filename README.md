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

## Pravila v2

Sva pravila i brojke (progresija SAN-a, troškovi sati, tipovi noćnih mora, razmak do BUĐENJA) su konstante na vrhu `server.js` - tu se radi balansiranje.
Pobjednik ima najviše bankiranih SAN bodova; kad se SAN i BUĐENJE susretnu, nebankirano se gubi. Noćna mora ima javan sljedeći potez. Prekid veze = automatsko povlačenje i bankiranje.
