const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const app = express(); const server = http.createServer(app); const io = new Server(server);
app.use(express.static(path.join(__dirname, 'public')));
const rooms = new Map();
app.get('/health', (_, res) => res.json({ ok: true, rooms: rooms.size }));

// ===== PRAVILA (jedno mjesto za balans) =====
const RING = 12, GAIN = [1, 2, 4, 7, 11, 16, 22, 30], MAX_HAND = 7, MAX_HOURS = 24, MAX_CATCHES = 3;
const HOURS_SLOT = [1, 2, 4], DRAW_SLOT = [1, 2, 2], ROUND_DRAW = 2;
const COST = { move1: 4, move3: 10, wake: 12, summon: 6 };
const gapFor = n => 14 + 4 * n; // razmak SAN <-> BUĐENJE: 2 igrača=22 ... 5 igrača=34
const NM = { // tipovi noćnih mora: raspon koraka + posebnost
  X: { name: 'Progonitelj', min: 2, max: 3 },
  Y: { name: 'Jurišnik', min: 3, max: 4 },
  Z: { name: 'Isisavač', min: 2, max: 3 },   // 3 koraka: svima −1 nebankirani SAN
  W: { name: 'Sjena', min: 1, max: 2 },      // hvata i susjedna polja (±1)
};
const rand = a => a[Math.floor(Math.random() * a.length)];
const ri = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
function makeDeck() {
  const d = [...Array(50)].map((_, i) => ({ type: 'move', value: [1, 1, 1, 2, 2, 2, 3, 3, 4][i % 9] }));
  for (let i = 0; i < 4; i++) d.push({ type: 'shield' }, { type: 'delay' });
  for (let i = 0; i < 20; i++) d.push({ type: 'nightmare' });
  return shuffle(d);
}
function player(id, name) { return { id, name, hand: [], deck: [], discard: [], hours: 0, banked: 0, unbanked: 0, crossings: 0, catches: 0, alive: true, retired: false, connected: true, shield: false, position: 0, plan: [] }; }
const active = r => r.players.filter(p => p.alive && !p.retired);
const log = (r, s) => r.log.push(s);
function publicState(r) {
  return { code: r.code, phase: r.phase, round: r.round, host: r.host, winner: r.winner, wake: r.gap, nightmare: r.nightmare, log: r.log.slice(-14),
    players: r.players.map(p => ({ ...p, deck: undefined, discard: undefined, deckCount: p.deck.length })) };
}
const emit = r => io.to(r.code).emit('state', publicState(r));
function rollNightmare(n) { const t = NM[n.type]; n.next = ri(t.min, t.max); }
function spawnNightmare(r) {
  if (r.nightmare) return;
  r.nightmare = { position: 6, type: rand(Object.keys(NM)) }; rollNightmare(r.nightmare);
  log(r, `Noćna mora se budi: ${NM[r.nightmare.type].name} (${r.nightmare.type}).`);
}
function draw(r, p, n) {
  for (let i = 0; i < n; i++) {
    if (!p.deck.length) { p.deck = shuffle(p.discard.splice(0)); if (!p.deck.length) break; }
    const c = p.deck.pop();
    if (c.type === 'nightmare') {
      if (!r.nightmare) spawnNightmare(r);
      else { p.hours = Math.min(MAX_HOURS, p.hours + 1); log(r, `${p.name} povlači Noćnu moru koja je već budna: +1 Sat.`); }
    } else if (p.hand.length < MAX_HAND) p.hand.push(c); else p.discard.push(c);
  }
}
function start(r) {
  r.phase = 'planning'; r.round = 1; r.winner = null; r.nightmare = null; r.log = [];
  r.gap = gapFor(r.players.length);
  r.players.forEach(p => Object.assign(p, { hand: [], deck: makeDeck(), discard: [], hours: 0, banked: 0, unbanked: 0, crossings: 0, catches: 0, alive: true, retired: false, shield: false, position: 0, plan: [] }));
  r.players.forEach(p => draw(r, p, 5));
  log(r, `Noć počinje. Razmak SAN↔BUĐENJE: ${r.gap}.`);
}
function catchPlayer(r, p) {
  if (!p.alive || p.retired) return;
  if (p.shield) { p.shield = false; log(r, `${p.name} je zaštićen Štitom — Noćna mora promašuje!`); return; }
  const lost = p.unbanked; p.unbanked = 0; p.crossings = 0; p.catches++;
  log(r, `Noćna mora hvata ${p.name}! Gubi ${lost} SAN i napredak (${p.catches}/${MAX_CATCHES}).`);
  if (p.catches >= MAX_CATCHES) { p.alive = false; log(r, `${p.name} je eliminisan (zadržava bankirano).`); }
}
function movePlayer(r, p, steps) {
  for (let i = 0; i < steps; i++) {
    const old = p.position; p.position = (old + 1) % RING;
    if (old === RING - 1) {
      p.crossings++; const gain = GAIN[Math.min(p.crossings - 1, GAIN.length - 1)]; p.unbanked += gain; r.gap--;
      log(r, `${p.name} prelazi ogradu: +${gain} SAN (nebankirano). BUĐENJE se približava.`);
    }
    if (r.nightmare && p.position === r.nightmare.position) { catchPlayer(r, p); break; }
  }
}
function moveNightmare(r) {
  const n = r.nightmare; if (!n) return;
  const steps = n.next, caught = new Set();
  for (let s = 0; s < steps; s++) {
    n.position = (n.position + 1) % RING;
    active(r).forEach(p => {
      const d = Math.min((p.position - n.position + RING) % RING, (n.position - p.position + RING) % RING);
      if ((p.position === n.position || (n.type === 'W' && d === 1)) && !caught.has(p.id)) { caught.add(p.id); catchPlayer(r, p); }
    });
  }
  if (n.type === 'Z' && steps === 3) { active(r).forEach(p => { p.unbanked = Math.max(0, p.unbanked - 1); }); log(r, 'Isisavač crpi: svima −1 nebankirani SAN.'); }
  log(r, `Noćna mora (${n.type}) ide ${steps} polja → polje ${n.position + 1}.`);
  rollNightmare(n);
}
function end(r, why) {
  r.phase = 'ended';
  const w = r.players.slice().sort((a, b) => b.banked - a.banked || a.catches - b.catches)[0];
  r.winner = w && w.id; log(r, why); if (w) log(r, `POBJEDNIK: ${w.name} sa ${w.banked} sačuvanih SAN.`);
}
function finishCheck(r) {
  if (r.phase === 'ended') return;
  if (!active(r).length) return end(r, 'Svi su se povukli ili su eliminisani.');
  if (r.gap <= 0) { active(r).forEach(p => { if (p.unbanked) log(r, `${p.name} gubi ${p.unbanked} nebankiranog SAN-a.`); p.unbanked = 0; }); end(r, 'SAN i BUĐENJE su se sreli. Nebankirano se gubi.'); }
}
function resolve(r) {
  r.phase = 'resolving';
  for (let slot = 1; slot <= 3; slot++) for (const p of r.players) {
    if (!p.alive || p.retired) continue;
    const a = p.plan.find(x => x.slot === slot); if (!a) continue;
    if (a.kind === 'move') {
      const c = a.card;
      if (c.type === 'move') movePlayer(r, p, c.value);
      else if (c.type === 'shield') { p.shield = true; log(r, `${p.name} aktivira Štit.`); }
      else if (c.type === 'delay' && r.nightmare) { r.nightmare.position = (r.nightmare.position - 2 + RING) % RING; log(r, `${p.name} vraća Noćnu moru 2 polja.`); }
      p.discard.push(c);
    } else if (a.kind === 'draw') draw(r, p, DRAW_SLOT[slot - 1]);
    else if (a.kind === 'hours') p.hours = Math.min(MAX_HOURS, p.hours + HOURS_SLOT[slot - 1]);
    if (r.gap <= 0) break;
  }
  moveNightmare(r);
  r.players.forEach(p => { if (p.alive && !p.retired) { draw(r, p, ROUND_DRAW); p.plan = []; } });
  r.gap--; log(r, `Kraj kruga ${r.round}: BUĐENJE napreduje. Preostalo: ${Math.max(0, r.gap)}.`);
  finishCheck(r);
  if (r.phase !== 'ended') { r.round++; r.phase = 'planning'; }
}
function tryResolve(r) {
  if (r.phase !== 'planning') return;
  if (!active(r).length) return finishCheck(r);
  if (active(r).every(x => x.plan.length === 3)) resolve(r);
}
const roomOf = id => [...rooms.values()].find(x => x.players.some(p => p.id === id));
function retire(r, p, why) {
  p.banked += p.unbanked; p.unbanked = 0; p.retired = true; p.plan = [];
  log(r, `${p.name} ${why} i bankira SAN (ukupno ${p.banked}).`);
  if (r.phase === 'planning') { finishCheck(r); tryResolve(r); }
}
io.on('connection', socket => {
  const nm = n => String(n || 'Igrač').slice(0, 18);
  const mk = (code, name, solo) => {
    const r = { code, host: socket.id, players: [player(socket.id, nm(name))], phase: 'lobby', round: 0, nightmare: null, gap: 0, log: [] };
    rooms.set(code, r); socket.join(code); socket.emit('joined', { code, id: socket.id }); if (solo) start(r); emit(r);
  };
  socket.on('create', ({ name }) => mk(Math.random().toString(36).slice(2, 6).toUpperCase(), name));
  socket.on('soloStart', ({ name }) => mk('S' + Math.random().toString(36).slice(2, 5).toUpperCase(), name, true));
  socket.on('join', ({ code, name }) => {
    const r = rooms.get((code || '').toUpperCase());
    if (!r) return socket.emit('errorMsg', 'Soba ne postoji.');
    if (r.phase !== 'lobby' || r.players.length >= 5) return socket.emit('errorMsg', 'Soba je puna ili je igra već počela.');
    r.players.push(player(socket.id, nm(name))); socket.join(r.code); socket.emit('joined', { code: r.code, id: socket.id }); log(r, `${nm(name)} se pridružio.`); emit(r);
  });
  socket.on('start', () => { const r = roomOf(socket.id); if (r && r.host === socket.id && (r.phase === 'lobby' || r.phase === 'ended')) { start(r); emit(r); } });
  socket.on('plan', ({ slot, kind, cardIndex }) => {
    const r = roomOf(socket.id); if (!r || r.phase !== 'planning') return;
    const p = r.players.find(x => x.id === socket.id);
    if (!p || !p.alive || p.retired || ![1, 2, 3].includes(slot) || p.plan.some(x => x.slot === slot)) return;
    let card = null;
    if (kind === 'move') { card = p.hand[cardIndex]; if (!card) return; p.hand.splice(cardIndex, 1); }
    else if (kind !== 'draw' && kind !== 'hours') return;
    p.plan.push({ slot, kind, card }); tryResolve(r); emit(r);
  });
  socket.on('retire', () => { const r = roomOf(socket.id); const p = r && r.players.find(x => x.id === socket.id); if (p && p.alive && !p.retired && r.phase === 'planning') { retire(r, p, 'se povlači'); emit(r); } });
  socket.on('buy', ({ item }) => {
    const r = roomOf(socket.id); const p = r && r.players.find(x => x.id === socket.id);
    if (!p || !p.alive || p.retired || r.phase !== 'planning' || !COST[item] || p.hours < COST[item]) return;
    if (item === 'summon' && r.nightmare) return;
    p.hours -= COST[item];
    if (item === 'move1') movePlayer(r, p, 1); if (item === 'move3') movePlayer(r, p, 3);
    if (item === 'wake') r.gap = Math.max(1, r.gap - 2); if (item === 'summon') spawnNightmare(r);
    log(r, `${p.name} troši sate (${item}).`); finishCheck(r); emit(r);
  });
  socket.on('disconnect', () => {
    const r = roomOf(socket.id); if (!r) return; const p = r.players.find(x => x.id === socket.id);
    if (r.phase === 'lobby') { r.players = r.players.filter(x => x.id !== socket.id); if (!r.players.length) rooms.delete(r.code); else { if (r.host === socket.id) r.host = r.players[0].id; emit(r); } return; }
    p.connected = false;
    if (p.alive && !p.retired && r.phase !== 'ended') retire(r, p, 'je izgubio vezu');
    if (r.players.every(x => !x.connected)) rooms.delete(r.code); else { if (r.host === socket.id) r.host = (r.players.find(x => x.connected) || {}).id; emit(r); }
  });
});
const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log('Dreambound listening on ' + PORT));
