const socket = io();
const $ = id => document.getElementById(id);
let roomCode = null, state = null, myId = null, isHost = false, lastPhase = '', lastRound = 0;
let chosenMoves = [], chosenDiscard = '';
const ACTIONS = ['Pomjeranje','Izvlačenje','Sati'];
function toast(msg){$('toast').textContent=msg;$('toast').classList.remove('hidden');clearTimeout(toast.t);toast.t=setTimeout(()=>$('toast').classList.add('hidden'),2800);}
function show(id){['home','lobby','game'].forEach(x=>$(x).classList.toggle('hidden',x!==id));}
function emitAck(event,data){return new Promise(resolve=>socket.emit(event,data,res=>resolve(res||{ok:false,error:'Greška veze.'})));}
function myPlayer(){return state?.players.find(p=>p.id===myId);}
for(let n=1;n<=12;n++){const label=document.createElement('span');label.textContent=n;label.className='clock-number';const a=(n-1)*Math.PI/6;label.style.left=`${50+44*Math.sin(a)}%`;label.style.top=`${50-44*Math.cos(a)}%`;document.getElementById('clockNumbers').appendChild(label);}
function openGame(){show('game');}

$('soloBtn').onclick=async()=>{const res=await emitAck('createRoom',{name:$('playerName').value||'Igrač',solo:true});if(!res.ok)return toast(res.error);roomCode=res.code;myId=socket.id;isHost=true;};
$('createBtn').onclick=async()=>{const res=await emitAck('createRoom',{name:$('playerName').value||'Igrač',solo:false});if(!res.ok)return toast(res.error);roomCode=res.code;myId=socket.id;isHost=true;show('lobby');$('lobbyCode').textContent=roomCode;};
$('joinBtn').onclick=async()=>{const code=$('roomCode').value.trim().toUpperCase();if(!code)return toast('Unesi kod sobe.');const res=await emitAck('joinRoom',{code,name:$('playerName').value||'Igrač'});if(!res.ok)return toast(res.error);roomCode=res.code;myId=socket.id;isHost=false;show('lobby');$('lobbyCode').textContent=roomCode;};
$('startBtn').onclick=async()=>{const res=await emitAck('startGame',{code:roomCode});if(!res.ok)toast(res.error);};
$('copyCode').onclick=()=>navigator.clipboard?.writeText(roomCode).then(()=>toast('Kod sobe kopiran.')).catch(()=>toast('Kod sobe: '+roomCode));
$('leaveLobby').onclick=()=>{roomCode=null;show('home');};
$('rulesOpen').onclick=$('rulesGame').onclick=()=>$('rulesModal').classList.remove('hidden');
$('rulesClose').onclick=()=>$('rulesModal').classList.add('hidden');
$('rulesModal').onclick=e=>{if(e.target===$('rulesModal'))$('rulesModal').classList.add('hidden');};
$('retireBtn').onclick=async()=>{if(!confirm('Povući se i bankirati sav trenutni SAN? Nakon povlačenja više ne igraš.'))return;const res=await emitAck('retire',{code:roomCode});if(!res.ok)toast(res.error);};
$('specialBtn').onclick=async()=>{const me=myPlayer();let replaceId;if(me?.specials.length>=2){const answer=prompt(`Imaš dvije specijalne karte. Koju vraćaš u špil?\n1. ${me.specials[0].name}\n2. ${me.specials[1].name}\nUpiši 1 ili 2.`);if(!answer)return;replaceId=me.specials[Number(answer)-1]?.id;if(!replaceId)return toast('Odabir mora biti 1 ili 2.');}const res=await emitAck('buySpecial',{code:roomCode,replaceId});if(!res.ok)toast(res.error);else toast('Dobijena specijalna karta: '+res.card.name);};
document.querySelectorAll('[data-pay]').forEach(btn=>btn.onclick=async()=>{const res=await emitAck('payMove',{code:roomCode,kind:btn.dataset.pay});if(!res.ok)toast(res.error);});

function readOrder(){return [...document.querySelectorAll('.slot select')].map(s=>s.value);}
function refreshChoices(){
  const order=readOrder(), moveSlot=order.indexOf('Pomjeranje')+1, drawSlot=order.indexOf('Izvlačenje')+1, me=myPlayer();
  const panel=$('cardChoices');let html='';
  if(moveSlot>1){const n=moveSlot-1;html+=`<div class="choice-block"><b>Odaberi ${n} ${n===1?'kartu Pomjeranja':'karte Pomjeranja'}</b><div class="choice-cards">${(me?.hand||[]).filter(c=>c.type==='move').map(c=>`<label class="mini-card ${chosenMoves.includes(c.id)?'selected':''}"><input type="checkbox" data-move="${c.id}" ${chosenMoves.includes(c.id)?'checked':''}><span class="mini-value">${c.value}</span><small>POMJERANJE</small></label>`).join('')||'<span class="muted small">Nema karata Pomjeranja u ruci.</span>'}</div><small class="muted">Odabrano: ${chosenMoves.length}/${n}</small></div>`;}
  if(drawSlot===1||drawSlot===3){html+=`<div class="choice-block"><b>Odaberi kartu koju odbacuješ</b><div class="discard-options">${(me?.hand||[]).map(c=>`<label><input type="radio" name="discard" value="${c.id}" ${chosenDiscard===c.id?'checked':''}> ${c.title||'Pomjeranje '+c.value}</label>`).join('')||'<span class="muted small">Ruka je prazna.</span>'}</div></div>`;}
  if(drawSlot===2||drawSlot===3){html+=`<div class="choice-block"><b>Ako izvlačenje prekorači limit, odbaci (opcionalno)</b><div class="discard-options">${(me?.hand||[]).filter(c=>c.id!==chosenDiscard).map(c=>`<label><input type="radio" name="overflow" value="${c.id}" ${window.chosenOverflow===c.id?'checked':''}> ${c.title||'Pomjeranje '+c.value}</label>`).join('')||'<span class="muted small">Nema dostupnih karata.</span>'}</div></div>`;}
  panel.innerHTML=html;panel.classList.toggle('hidden',!html);
  panel.querySelectorAll('[data-move]').forEach(el=>el.onchange=()=>{const id=el.dataset.move;if(el.checked){if(!chosenMoves.includes(id))chosenMoves.push(id);}else chosenMoves=chosenMoves.filter(x=>x!==id);refreshChoices();});
  panel.querySelectorAll('input[name="discard"]').forEach(el=>el.onchange=()=>{chosenDiscard=el.value;window.chosenOverflow='';refreshChoices();});
  panel.querySelectorAll('input[name="overflow"]').forEach(el=>el.onchange=()=>{window.chosenOverflow=el.value;refreshChoices();});
}
document.querySelectorAll('.slot select').forEach(sel=>sel.onchange=()=>{chosenMoves=[];chosenDiscard='';document.querySelectorAll('.slot select').forEach(s=>{if(s!==sel&&s.value===sel.value)s.value='';});refreshChoices();});
$('submitPlan').onclick=async()=>{
  const order=readOrder();if(order.some(x=>!x)||new Set(order).size!==3)return toast('Postavi Pomjeranje, Izvlačenje i Sati po jednom.');
  const moveSlot=order.indexOf('Pomjeranje')+1, need=moveSlot-1;if(chosenMoves.length!==need)return toast(`Odaberi tačno ${need} kartu(a) Pomjeranja.`);
  const drawSlot=order.indexOf('Izvlačenje')+1;if((drawSlot===1||drawSlot===3)&&myPlayer()?.hand.length&&!chosenDiscard)return toast('Odaberi kartu koju odbacuješ.');
  const res=await emitAck('submitPlan',{code:roomCode,order,moves:{Pomjeranje:chosenMoves},discards:{Izvlačenje:chosenDiscard,overflow:window.chosenOverflow||''}});if(!res.ok)return toast(res.error);$('submitPlan').disabled=true;$('waitMessage').textContent='Raspored je zaključan. Čeka se da ostali igrači završe.';
};

function renderLobby(){const names=state.players.map((p,i)=>`<div class="lobby-player"><span class="avatar" style="--player:${p.color}">${p.name.slice(0,1).toUpperCase()}</span><b>${escapeHtml(p.name)}</b>${p.id===state.host?'<small>DOMAĆIN</small>':''}</div>`).join('');$('lobbyPlayers').innerHTML=names;$('startBtn').classList.toggle('hidden',myId!==state.host);$('lobbyCode').textContent=state.code;show('lobby');}
function renderGame(){const me=myPlayer();if(!me)return;
  $('roundNo').textContent=state.round;$('awakeningNo').textContent=state.awakening;$('playerCount').textContent=`${state.activeCount}/${state.players.length}`;$('phaseStatus').textContent=state.phase==='planning'?'PLANIRANJE':state.phase==='resolving'?'IZVRŠAVANJE':'ZAVRŠENO';
  $('clockCount').textContent=me.clocks;$('runSan').textContent=me.runSan;$('bankedSan').textContent=me.banked;$('handCount').textContent=`${me.handCount} / ${me.specials.some(s=>s.effect==='hand7')?7:5}`;$('deckCount').textContent=me.deckCount;$('discardCount').textContent=me.discardCount;$('myProgress').textContent=`${me.progress} / ${state.awakening}`;$('trackGap').textContent=`${Math.max(0,state.awakening-me.progress)} do buđenja`;
  const pct=Math.min(100,me.progress/Math.max(1,state.awakening)*100);$('trackFill').style.width=pct+'%';$('myTrackToken').style.left=`${pct}%`;
  $('handCards').innerHTML=me.hand.map(c=>`<div class="hand-card ${c.special?'special-move':''}"><span class="card-gem">✦</span><strong>${c.value}</strong><small>${escapeHtml(c.title||'POMJERANJE')}</small></div>`).join('')||'<p class="muted small">Ruka je prazna.</p>';
  $('specialCards').innerHTML=me.specials.map(s=>`<div class="special-card"><b>${escapeHtml(s.name)}</b><small>${escapeHtml(s.text)}</small>${s.effect==='summon'?`<button class="special-use" data-special="${s.id}">Pozovi Noćnu moru</button>`:s.effect==='ignoreNightmare'?`<button class="special-use" data-special="${s.id}">${s.armed?'Zaštita aktivna · isključi':'Aktiviraj zaštitu'}</button>`:''}</div>`).join('')||'<span class="muted small">Nema specijalnih karata</span>';
  $('specialCards').querySelectorAll('[data-special]').forEach(btn=>btn.onclick=async()=>{const s=me.specials.find(x=>x.id===btn.dataset.special);let choice;if(s?.effect==='summon'){choice=prompt('Plati 10 sati upiši "clocks" ili 2 SAN upiši "san".');if(!choice)return;choice=choice.trim().toLowerCase();}const res=await emitAck('useSpecial',{code:roomCode,id:btn.dataset.special,choice});if(!res.ok)toast(res.error);});
  $('eventLog').innerHTML=(state.log||[]).slice(-6).reverse().map(line=>`<p>${escapeHtml(line)}</p>`).join('');
  $('nightmareStatus').textContent=state.nightmare?`Vrsta ${state.nightmare.type} · polje ${state.nightmare.position}`:'Još spava';$('nightmarePanel').classList.toggle('awake',!!state.nightmare);
  const token=$('myToken');token.style.left=`${50+40*Math.sin((me.position-1)*Math.PI/6)}%`;token.style.top=`${50-40*Math.cos((me.position-1)*Math.PI/6)}%`;token.textContent=me.name.slice(0,1).toUpperCase();
  document.querySelectorAll('.other-token').forEach(el=>el.remove());state.players.filter(p=>p.id!==myId).forEach(p=>{const t=document.createElement('div');t.className='clock-token player-token other-token';t.textContent=p.name.slice(0,1).toUpperCase();t.style.left=`${50+40*Math.sin((p.position-1)*Math.PI/6)}%`;t.style.top=`${50-40*Math.cos((p.position-1)*Math.PI/6)}%`;t.style.background=p.color;t.style.color='#17152a';t.title=p.name;document.querySelector('.clock-face').appendChild(t);});
  const nm=$('nightmareToken');nm.classList.toggle('hidden',!state.nightmare);if(state.nightmare){nm.style.left=`${50+40*Math.sin((state.nightmare.position-1)*Math.PI/6)}%`;nm.style.top=`${50-40*Math.cos((state.nightmare.position-1)*Math.PI/6)}%`;}
  $('playerList').innerHTML=state.players.map(p=>`<div class="player-row ${p.id===myId?'you':''} ${p.retired||p.eliminated?'inactive':''}"><span class="avatar" style="--player:${p.color}">${p.name.slice(0,1).toUpperCase()}</span><div class="player-data"><b>${escapeHtml(p.name)} ${p.id===myId?'<i>TI</i>':''}</b><small>${p.retired?'Povukao se':p.eliminated?'Eliminisan':`Pozicija ${p.position} · ${p.hits}/3 hvatanja`}</small></div><strong>${p.banked} <small>SAN</small></strong></div>`).join('');
  $('submitPlan').disabled=me.submitted||!active(me)||state.phase!=='planning';$('submitPlan').textContent=me.submitted?'Čeka se ostale igrače':'Potvrdi raspored akcija ↗';$('waitMessage').textContent=me.submitted?'Tvoj raspored je zaključan.':state.phase==='finished'?'Partija je završena.':`Potvrđeno: ${state.plansSubmitted}/${state.activeCount}`;
  $('retireBtn').disabled=!active(me)||state.phase!=='planning';$('specialBtn').disabled=!active(me)||me.clocks<24;document.querySelectorAll('[data-pay]').forEach(btn=>btn.disabled=!active(me)||state.phase!=='planning');
  document.querySelectorAll('.slot select').forEach(s=>s.disabled=me.submitted||state.phase!=='planning');refreshChoices();
  if(state.phase==='finished'){const winner=state.players.find(p=>p.id===state.winner);toast(winner?`Pobjednik: ${winner.name}`:'Partija je završena.');$('phaseStatus').textContent='KRAJ IGRE';}
}
function active(p){return !p.retired&&!p.eliminated;}
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
socket.on('state',s=>{if(lastRound&&s.round!==lastRound){chosenMoves=[];chosenDiscard='';window.chosenOverflow='';document.querySelectorAll('.slot select').forEach(el=>el.value='');}lastRound=s.round;state=s;if(!myId)myId=socket.id;if(state.phase==='lobby'){renderLobby();return;}if(state.phase==='planning'||state.phase==='resolving'||state.phase==='finished'){openGame();renderGame();}});
socket.on('connect',()=>{if(!myId)myId=socket.id;});
$('mobileInventory').onclick=()=>$('handCards').scrollIntoView({behavior:'smooth',block:'center'});$('mobilePlayers').onclick=()=>$('playerList').scrollIntoView({behavior:'smooth',block:'center'});
