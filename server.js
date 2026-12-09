const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const crypto = require('crypto');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health', (_, res) => res.json({ ok: true, game: 'DREAMBOUND' }));

const rooms = new Map();
const MOVE_DECK = [
  ...[1,2,3].flatMap(value => Array.from({length:15}, (_,i)=>({id:`m${value}-${i}`,type:'move',value,title:`Pomjeranje ${value}`}))),
  ...Array.from({length:3},(_,i)=>({id:`moon-${i}`,type:'move',value:4,title:'Mjesečev skok',special:true})),
  ...Array.from({length:2},(_,i)=>({id:`star-${i}`,type:'move',value:5,title:'Zvjezdani nalet',special:true}))
];
const NIGHTMARE_DECK = Array.from({ length: 25 }, (_, i) => ({ id: `n${i}`, type: 'nightmare', title: 'Noćna mora' }));
const SPECIALS = [
  { id:'s1', name:'Dvostruki san', text:'Svaki prelazak ograde pomjera tvoj SAN napred 2 mjesta umjesto 1.', effect:'doubleProgress' },
  { id:'s2', name:'Usporeno buđenje', text:'Cijena pomjeranja SAN/BUĐENJE tokena pada sa 24 na 20 sati.', effect:'cheapTrack' },
  { id:'s3', name:'Ponoćni reset', text:'Svi igrači gube sve satove.', effect:'resetClocks' },
  { id:'s4', name:'Vječni sat', text:'Tvoj maksimum satova postaje 48.', effect:'clock48' },
  { id:'s5', name:'Prošireni džepovi', text:'Tvoj limit karata u ruci postaje 7.', effect:'hand7' },
  { id:'s6', name:'Zovi sjenku', text:'Jednom po partiji možeš platiti 10 sati ili 2 SAN i prizvati noćnu moru.', effect:'summon' },
  { id:'s7', name:'Laki korak', text:'Svako drugo odigrano pomjeranje dobija +1 korak.', effect:'everySecond' },
  { id:'s8', name:'Zaštita od straha', text:'Kada izvučeš Noćnu moru, možeš je odbaciti bez prizivanja.', effect:'ignoreNightmare' },
  { id:'s9', name:'Satni prihod', text:'Na početku svakog kruga dobijaš +1 sat.', effect:'hourIncome' },
  { id:'s10', name:'Mjesta moći', text:'Stajanje na 3 ili 9 daje +2 SAN; na 2, 4, 8 ili 10 daje +1 SAN.', effect:'dreamPlaces' }
];

function shuffle(a) { const b = [...a]; for (let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];} return b; }
function makePlayer(id, name) {
  const deck = shuffle([...MOVE_DECK.map(c=>({...c})), ...NIGHTMARE_DECK.map(c=>({...c}))]);
  const p = { id, name: String(name || 'Igrač').slice(0,18), position: 1, progress: 0, crossings: 0, runSan: 0, banked: 0, clocks: 0, hand: [], discard: [], deck, specials: [], hits: 0, eliminated: false, retired: false, movesPlayed: 0, submitted: false, plan: null, color: ['#9b8cff','#f3b75d','#62c9bd','#e77caa','#8db6ff'][Math.floor(Math.random()*5)] };
  return p;
}
function reshuffleIfNeeded(p) { if (!p.deck.length && p.discard.length) { p.deck = shuffle(p.discard); p.discard = []; } }
function draw(p, count, room) {
  let drawn = [];
  for (let i=0;i<count;i++) {
    reshuffleIfNeeded(p); if (!p.deck.length) break;
    const c = p.deck.pop();
    if (c.type === 'nightmare') {
      if (p.specials.some(s=>s.effect==='ignoreNightmare' && s.armed)) { p.discard.push(c); const shield=p.specials.find(s=>s.effect==='ignoreNightmare' && s.armed); if(shield)shield.armed=false; if(room)room.log.push(`${p.name} je iskoristio Zaštitu od straha i odbacio Noćnu moru.`); }
      else if (room && !room.nightmare) { p.discard.push(c); room.nightmare={position:1,type:['X','Y','Z','W'][Math.floor(Math.random()*4)],protectedPlayer:null}; room.log.push(`${p.name} je probudio Noćnu moru ${room.nightmare.type}.`); }
      else { p.discard.push(c); p.clocks=Math.min(clockMax(p),p.clocks+1); i--; }
    } else { p.hand.push(c); drawn.push(c); }
  }
  return drawn;
}
function clockMax(p){ return p.specials.some(s=>s.effect==='clock48')?48:24; }
function handMax(p){ return p.specials.some(s=>s.effect==='hand7')?7:5; }
function active(p){return !p.retired&&!p.eliminated;}
function publicRoom(r, viewerId) {
  return { code:r.code, host:r.host, phase:r.phase, round:r.round, players:r.players.map(p=>({id:p.id,name:p.name,position:p.position,progress:p.progress,crossings:p.crossings,runSan:p.runSan,banked:p.banked,clocks:p.clocks,hand:p.id===viewerId?p.hand.map(c=>({id:c.id,type:c.type,value:c.value,title:c.title,special:!!c.special})):[],handCount:p.hand.length,deckCount:p.deck.length,discardCount:p.discard.length,specials:p.specials.map(s=>({id:s.id,name:s.name,text:s.text,effect:s.effect,armed:!!s.armed})),hits:p.hits,eliminated:p.eliminated,retired:p.retired,submitted:p.submitted,color:p.color})), nightmare:r.nightmare, awakening:r.awakening, log:r.log.slice(-12), winner:r.winner, actionStage:r.actionStage, plansSubmitted:r.players.filter(p=>active(p)&&p.submitted).length, activeCount:r.players.filter(active).length, pending:r.pending }; }
function emitRoom(r){for(const p of r.players){io.to(p.id).emit('state',publicRoom(r,p.id));}}
function log(r,s){r.log.push(s);r.log=r.log.slice(-40);}
function newRoom(hostId,name,solo=false){const code=crypto.randomBytes(3).toString('hex').toUpperCase();const r={code,host:hostId,players:[],phase:'lobby',round:1,nightmare:null,awakening:40,log:[],winner:null,actionStage:0,pending:null,solo};const first=makePlayer(hostId,name);r.players.push(first);rooms.set(code,r);draw(first,5,r);return r;}
function getPlayer(r,id){return r.players.find(p=>p.id===id);}
function rewardForCrossing(p,r){
  const ladder=[1,2,4,7,11,16,22,30];
  const n=Math.min(30, ladder[Math.min(p.crossings,ladder.length-1)] || 30);
  p.crossings++;
  p.progress=Math.min(40,p.progress+(p.specials.some(s=>s.effect==='doubleProgress')?2:1));
  p.runSan+=n;
  if(p.progress>=r.awakening){r.winner=p.id;r.phase='finished';log(r,`${p.name} je stigao do BUĐENJA i pobijedio!`);}
}
function movePlayer(p,steps,r){
  for(let i=0;i<steps;i++){
    p.position=p.position%12+1;
    if(p.position===1) rewardForCrossing(p,r);
    if(p.specials.some(s=>s.effect==='dreamPlaces')) { if([3,9].includes(p.position))p.runSan+=2; else if([2,4,8,10].includes(p.position))p.runSan+=1; }
    if(r.phase==='finished') return;
  }
}
function applySpecial(p,card,r){
  if(card.effect==='resetClocks'){r.players.forEach(x=>x.clocks=0);}
  else if(card.effect==='summon'){ /* activated by player when ready */ }
}
function resolveAction(r,p,slot,action,moveIds,discardId,overflowId){
  if(!active(p))return;
  if(action==='Pomjeranje'){
    const count=slot-1; const chosen=(moveIds||[]).map(id=>p.hand.find(c=>c.id===id)).filter(Boolean).slice(0,count);
    if(chosen.length!==count){log(r,`${p.name}: nedostaju karte Pomjeranja za akciju.`);return;}
    chosen.forEach(c=>{p.hand=p.hand.filter(x=>x.id!==c.id);p.discard.push(c);p.movesPlayed++;let steps=c.value||1;if(p.specials.some(s=>s.effect==='everySecond')&&p.movesPlayed%2===0)steps++;movePlayer(p,steps,r);});
    log(r,`${p.name} je odigrao ${count} ${count===1?'kartu':'karata'} Pomjeranja.`);
  } else if(action==='Izvlačenje'){
    const drawCount=slot===3?2:1; const mustDiscard=slot===1||slot===3?1:0;
    if(mustDiscard && p.hand.length && discardId){const c=p.hand.find(x=>x.id===discardId);if(c){p.hand=p.hand.filter(x=>x.id!==c.id);p.discard.push(c);}}
    draw(p,drawCount,r);
    if(p.hand.length>handMax(p)&&overflowId){const chosen=p.hand.find(c=>c.id===overflowId);if(chosen){p.hand=p.hand.filter(c=>c.id!==overflowId);p.discard.push(chosen);}}while(p.hand.length>handMax(p)){const c=p.hand.shift();p.discard.push(c);}
    log(r,`${p.name} je koristio Izvlačenje na polju ${slot}.`);
  } else if(action==='Sati'){
    const amount=[0,1,3,7][slot];p.clocks=Math.min(clockMax(p),p.clocks+amount);log(r,`${p.name} je dobio ${amount} satova.`);
  }
}
function nightmareTurn(r){
  if(!r.nightmare)return;
  const nm=r.nightmare;const roll=(nm.type==='Y')?(Math.random()<.5?3:4):(Math.random()<.5?2:3);let prev=nm.position;
  for(let i=1;i<=roll;i++){
    nm.position=nm.position%12+1;
    for(const p of r.players){if(!active(p))continue;if(p.position===nm.position){
      if(nm.type==='X'&&!nm.protectedPlayer){const lowest=Math.min(...r.players.filter(active).map(x=>x.runSan));if(p.runSan===lowest){nm.protectedPlayer=p.id;log(r,`Noćna mora X je poštedjela ${p.name}, igrača s najmanje nebankiranog SAN-a.`);continue;}}
      p.runSan=0;p.progress=0;p.crossings=0;p.hits++;log(r,`Noćna mora je uhvatila ${p.name}! Gubi nebankirani SAN i vraća SAN marker na početak (${p.hits}/3).`);
      if(p.hits>=3){p.eliminated=true;log(r,`${p.name} je trajno eliminisan.`);}
    }}
  }
  if(nm.type==='Z'&&roll===3){r.players.filter(active).forEach(p=>{p.runSan=Math.max(0,p.runSan-1);});log(r,'Noćna mora Z: svi aktivni igrači gube 1 SAN.');}
  log(r,`Noćna mora ${nm.type} pomjerila se ${roll} polja.`);
  if(!r.players.some(active)){r.phase='finished';const ranked=[...r.players].sort((a,b)=>b.banked-a.banked);r.winner=ranked[0]&&ranked[0].banked>0?ranked[0].id:null;log(r,r.winner?`Svi aktivni igrači su eliminisani ili su se povukli. Pobjednik po bankiranom SAN-u je ${ranked[0].name}.`:'Svi igrači su eliminisani ili su se povukli bez bankiranog SAN-a.');}
}
function resolveRound(r){
  r.phase='resolving';
  for(let slot=1;slot<=3;slot++){
    for(const p of r.players){if(!active(p)||!p.plan)continue;const action=p.plan.order[slot-1];resolveAction(r,p,slot,action,p.plan.moves[action]||[],p.plan.discards[action],p.plan.discards.overflow);if(r.phase==='finished')return;}
  }
  nightmareTurn(r);
  r.players.forEach(p=>{p.submitted=false;p.plan=null;if(active(p)&&p.specials.some(s=>s.effect==='hourIncome'))p.clocks=Math.min(clockMax(p),p.clocks+1);});
  if(r.phase!=='finished'){r.round++;r.phase='planning';log(r,`Počinje krug ${r.round}.`);}
}
function maybeResolve(r){if(r.phase==='planning'&&r.players.filter(active).every(p=>p.submitted)){resolveRound(r);}}

io.on('connection',socket=>{
  socket.on('createRoom',({name,solo},cb={})=>{const r=newRoom(socket.id,name,!!solo);socket.join(r.code);if(solo){r.phase='planning';log(r,'Solo partija je počela.');}cb({ok:true,code:r.code});emitRoom(r);});
  socket.on('joinRoom',({code,name},cb={})=>{const r=rooms.get(String(code||'').toUpperCase());if(!r)return cb({ok:false,error:'Soba ne postoji.'});if(r.phase!=='lobby')return cb({ok:false,error:'Partija je već počela.'});if(r.players.length>=5)return cb({ok:false,error:'Soba je puna (maksimalno 5 igrača).'});const p=makePlayer(socket.id,name);r.players.push(p);draw(p,5,r);socket.join(r.code);log(r,`${p.name} se pridružio sobi.`);cb({ok:true,code:r.code});emitRoom(r);});
  socket.on('startGame',({code},cb={})=>{const r=rooms.get(code);if(!r)return cb({ok:false,error:'Soba ne postoji.'});if(r.host!==socket.id)return cb({ok:false,error:'Samo domaćin može pokrenuti igru.'});if(r.players.length<1)return cb({ok:false,error:'Nema igrača.'});r.phase='planning';log(r,'Partija je počela. Svaki igrač ima tri stalne akcije.');cb({ok:true});emitRoom(r);});
  socket.on('submitPlan',({code,order,moves,discards},cb={})=>{const r=rooms.get(code);if(!r||r.phase!=='planning')return cb({ok:false,error:'Trenutno nije faza planiranja.'});const p=getPlayer(r,socket.id);if(!p||!active(p))return cb({ok:false,error:'Nisi aktivan igrač.'});if(p.submitted)return cb({ok:false,error:'Već si potvrdio ovaj krug.'});if(!Array.isArray(order)||order.length!==3||new Set(order).size!==3||['Pomjeranje','Izvlačenje','Sati'].some(a=>!order.includes(a)))return cb({ok:false,error:'Moraš rasporediti sve tri akcije jednom.'});
    const m=moves||{};for(let slot=1;slot<=3;slot++){const a=order[slot-1],needed=a==='Pomjeranje'?slot-1:0;const ids=(m[a]||[]);if(ids.length!==needed)return cb({ok:false,error:`Akcija Pomjeranje na polju ${slot} zahtijeva ${needed} kartu(a).`});if(ids.some(id=>!p.hand.some(c=>c.id===id&&c.type==='move')))return cb({ok:false,error:'Odabrana karta Pomjeranja nije u tvojoj ruci.'});}
    p.plan={order,moves:m,discards:discards||{}};p.submitted=true;log(r,`${p.name} je zaključao raspored akcija.`);cb({ok:true});maybeResolve(r);emitRoom(r);});
  socket.on('retire',({code},cb={})=>{const r=rooms.get(code);const p=r&&getPlayer(r,socket.id);if(!p||!active(p))return cb({ok:false,error:'Ne možeš se povući.'});p.banked+=p.runSan;p.runSan=0;p.retired=true;log(r,`${p.name} se povukao i bankirao SAN.`);if(!r.players.some(active)){r.phase='finished';const sorted=[...r.players].sort((a,b)=>b.banked-a.banked);r.winner=sorted[0]?.id||null;log(r,`Partija je završena. Najviše bankiranog SAN ima ${sorted[0]?.name||'niko'}.`);}else maybeResolve(r);cb({ok:true});emitRoom(r);});
  socket.on('buySpecial',({code,replaceId},cb={})=>{const r=rooms.get(code);const p=r&&getPlayer(r,socket.id);if(!p||!active(p))return cb({ok:false,error:'Nisi aktivan igrač.'});if(p.clocks<24)return cb({ok:false,error:'Potrebno je 24 sata.'});if(p.specials.length>=2){if(!replaceId||!p.specials.some(s=>s.id===replaceId))return cb({ok:false,error:'Odaberi koju od dvije specijalne karte vraćaš u špil.'});p.specials=p.specials.filter(s=>s.id!==replaceId);}p.clocks-=24;const owned=new Set(p.specials.map(s=>s.id));const available=SPECIALS.filter(s=>!owned.has(s.id));const s=available[Math.floor(Math.random()*available.length)];if(!s)return cb({ok:false,error:'Nema dostupnih specijalnih karata.'});p.specials.push({...s});applySpecial(p,s,r);log(r,`${p.name} je dobio specijalnu kartu: ${s.name}.`);cb({ok:true,card:s});emitRoom(r);});
  socket.on('useSpecial',({code,id,choice},cb={})=>{const r=rooms.get(code);const p=r&&getPlayer(r,socket.id);if(!p||!active(p))return cb({ok:false,error:'Nisi aktivan igrač.'});const card=p.specials.find(s=>s.id===id);if(!card)return cb({ok:false,error:'Specijalna karta nije pronađena.'});if(card.effect==='summon'){if(r.nightmare)return cb({ok:false,error:'Noćna mora je već u igri.'});if(choice==='clocks'){if(p.clocks<10)return cb({ok:false,error:'Potrebno je 10 sati.'});p.clocks-=10;}else if(choice==='san'){if(p.runSan<2)return cb({ok:false,error:'Potrebna su 2 nebankirana SAN-a.'});p.runSan-=2;}else return cb({ok:false,error:'Odaberi način plaćanja.'});r.nightmare={position:1,type:'W',protectedPlayer:null};p.specials=p.specials.filter(s=>s.id!==id);log(r,`${p.name} je pozvao Noćnu moru koristeći ${card.name}.`);}else if(card.effect==='ignoreNightmare'){card.armed=!card.armed;log(r,`${p.name} je ${card.armed?'aktivirao':'isključio'} Zaštitu od straha.`);}else return cb({ok:false,error:'Ova specijalna karta ima pasivni efekat ili se aktivira pri izvlačenju.'});cb({ok:true});emitRoom(r);});
  socket.on('payMove',({code,kind},cb={})=>{const r=rooms.get(code);const p=r&&getPlayer(r,socket.id);if(!p||!active(p))return cb({ok:false,error:'Nisi aktivan igrač.'});if(r.phase!=='planning'||p.submitted)return cb({ok:false,error:'Ovu akciju možeš koristiti prije potvrde poteza.'});if(kind==='one'||kind==='three'){const cost=kind==='one'?4:8,steps=kind==='one'?1:3;if(p.clocks<cost)return cb({ok:false,error:`Potrebno je ${cost} sati.`});p.clocks-=cost;movePlayer(p,steps,r);log(r,`${p.name} je platio ${cost} sati za pomjeranje.`);}else if(kind==='track'){const cost=p.specials.some(s=>s.effect==='cheapTrack')?20:24;if(p.clocks<cost)return cb({ok:false,error:`Potrebno je ${cost} sati.`});p.clocks-=cost;p.progress=Math.min(40,p.progress+1);if(p.progress>=r.awakening){r.phase='finished';r.winner=p.id;log(r,`${p.name} je stigao do BUĐENJA.`);}}else if(kind==='awakening'){const cost=p.specials.some(s=>s.effect==='cheapTrack')?20:24;if(p.clocks<cost)return cb({ok:false,error:`Potrebno je ${cost} sati.`});if(r.awakening<=1)return cb({ok:false,error:'BUĐENJE je već na minimumu.'});p.clocks-=cost;r.awakening--;if(r.players.some(x=>x.progress>=r.awakening)){r.phase='finished';r.winner=r.players.find(x=>x.progress>=r.awakening).id;}}cb({ok:true});emitRoom(r);});
  socket.on('disconnect',()=>{for(const r of rooms.values()){const p=getPlayer(r,socket.id);if(p){p.connected=false;if(r.phase==='lobby')r.players=r.players.filter(x=>x!==p);if(active(p)&&r.phase==='planning'){p.banked+=p.runSan;p.runSan=0;p.retired=true;log(r,`${p.name} je izgubio vezu i automatski se povukao; trenutni SAN je bankiran.`);}else log(r,`${p.name} je izgubio vezu.`);if(r.host===socket.id&&r.phase==='lobby'){const next=r.players.find(x=>x.id!==socket.id);if(next)r.host=next.id;}if(r.phase==='planning')maybeResolve(r);emitRoom(r);if(r.players.every(x=>x.connected===false)||!r.players.length)rooms.delete(r.code);}}});
});

const PORT=process.env.PORT||3000;server.listen(PORT,'0.0.0.0',()=>console.log(`DREAMBOUND running on ${PORT}`));
