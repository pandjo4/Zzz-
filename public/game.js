const TOKEN=sessionStorage.db_token||(sessionStorage.db_token=(crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2)+Date.now())),socket=io({auth:{token:TOKEN}}),$=i=>document.getElementById(i);
const ACT=['Pomjeranje','Izvlačenje','Sati'],ICON={Pomjeranje:'👣','Izvlačenje':'🃏',Sati:'⌛'},LADDER=[1,2,4,7,11,16,22,30];
let S=null,code=null,myId=null,plan=[null,null,null],mv=[],disc='',over='',lastRound=0,seen=new Set(),ended=false;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const act=p=>!p.retired&&!p.eliminated,me=()=>S&&S.players.find(p=>p.id===myId);
const has=(p,e)=>p.specials.some(s=>s.effect===e);
function toast(m,t=''){const e=document.createElement('div');e.className='toast '+t;e.textContent=m;$('toasts').appendChild(e);setTimeout(()=>e.remove(),3200);}
const ask=(ev,d)=>new Promise(r=>socket.emit(ev,d,x=>r(x||{ok:false,error:'Greška veze.'})));
function show(id){['home','lobby','game'].forEach(x=>$(x).classList.toggle('hidden',x!==id));scrollTo(0,0);}
function dlg(title,html,btns){return new Promise(res=>{$('dlgT').textContent=title;$('dlgB').innerHTML=html;$('dlgF').innerHTML='';btns.forEach(b=>{const e=document.createElement('button');e.className='btn '+(b.cls||'');e.textContent=b.label;e.onclick=()=>{$('dlg').classList.add('hidden');res(b.val);};$('dlgF').appendChild(e);});$('dlg').classList.remove('hidden');});}
/* home & lobby */
$('name').value=localStorage.getItem('db_name')||'';
const q=new URLSearchParams(location.search).get('room');if(q)$('roomIn').value=q.toUpperCase();
const nm=()=>{const n=($('name').value||'Igrač').trim();localStorage.setItem('db_name',n);return n;};
async function enter(ev,d,solo){const r=await ask(ev,d);if(!r.ok)return toast(r.error,'bad');code=r.code;myId=TOKEN;if(!solo)show('lobby');}
$('solo').onclick=()=>enter('createRoom',{name:nm(),solo:true,bots:0},true);$('solo2').onclick=()=>enter('createRoom',{name:nm(),solo:true,bots:2},true);
$('create').onclick=()=>enter('createRoom',{name:nm(),solo:false});
$('join').onclick=()=>{const c=$('roomIn').value.trim().toUpperCase();if(!c)return toast('Unesi kod sobe.','bad');enter('joinRoom',{code:c,name:nm()});};
$('roomIn').onkeydown=e=>{if(e.key==='Enter')$('join').click();};
$('start').onclick=async()=>{const r=await ask('startGame',{code});if(!r.ok)toast(r.error,'bad');};
$('copyCode').onclick=()=>navigator.clipboard?.writeText(code).then(()=>toast('Kod kopiran.','good'));
$('copyLink').onclick=()=>navigator.clipboard?.writeText(location.origin+'/?room='+code).then(()=>toast('Link kopiran.','good'));
$('leave').onclick=async()=>{await ask('leaveRoom',{});location.href='/';};
document.querySelectorAll('[data-rules]').forEach(b=>b.onclick=()=>$('rules').classList.remove('hidden'));
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$('rules').classList.add('hidden'));
$('rules').onclick=e=>{if(e.target.id==='rules')$('rules').classList.add('hidden');};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-tab]').forEach(x=>x.classList.toggle('on',x===b));document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('on',p.dataset.pane===b.dataset.tab));scrollTo({top:0,behavior:'smooth'});});
/* board */
const C=160,R=112,pt=(n,r=R)=>{const a=(n-1)*Math.PI/6;return[C+r*Math.sin(a),C-r*Math.cos(a)];};
(function(){let h=`<circle class="ring" cx="${C}" cy="${C}" r="${R}"/>`;const fa=-Math.PI/12,f=r=>[C+r*Math.sin(fa),C-r*Math.cos(fa)];const[a,b]=[f(R-24),f(R+24)],l=f(R+36);
h+=`<line class="gate" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/><text class="gl" x="${l[0]}" y="${l[1]}">OGRADA</text>`;
for(let n=1;n<=12;n++){const[x,y]=pt(n);h+=`<circle id="nd${n}" class="node" cx="${x}" cy="${y}" r="15"/><text class="nt" x="${x}" y="${y}">${n}</text>`;}
h+=`<text class="ctr" id="cMain" x="${C}" y="${C-6}" font-size="30">✦</text><text class="ctr" id="cSub" x="${C}" y="${C+22}" font-size="9" style="fill:#9d9bc8;font-family:Manrope;font-weight:700;letter-spacing:.1em"></text><g id="toks"></g>`;$('board').innerHTML=h;})();
function tok(id,cls,txt,fill,x,y){let g=document.getElementById('tk_'+id);if(!g){g=document.createElementNS('http://www.w3.org/2000/svg','g');g.id='tk_'+id;g.setAttribute('class','tok '+cls);g.innerHTML=`<circle r="${cls.includes('nm')?15:11}"/><text>${txt}</text>`;$('toks').appendChild(g);}
g.querySelector('circle').style.fill=fill;g.style.transform=`translate(${x}px,${y}px)`;g.classList.toggle('out',false);return g;}
/* render */
function render(){const m=me();if(!m)return;const fin=S.phase==='finished';
$('round').textContent=S.round;$('phase').textContent=fin?'KRAJ':S.phase==='resolving'?'IZVRŠAVANJE':'PLANIRANJE';$('phase').className='pill '+(fin?'end':'live');
const cmax=has(m,'clock48')?48:24,hmax=has(m,'hand7')?7:5;
$('sClocks').textContent=m.clocks;$('sClocksBar').style.width=Math.min(100,m.clocks/cmax*100)+'%';$('sRun').textContent=m.runSan;$('sBank').textContent=m.banked;$('sHearts').textContent='♥'.repeat(3-m.hits)+'♡'.repeat(m.hits);
/* board */
const cnt={};S.players.forEach(p=>{const i=cnt[p.position]=(cnt[p.position]||0);cnt[p.position]++;p._i=i;});
for(let n=1;n<=12;n++){const e=$('nd'+n);e.setAttribute('class','node'+(has(m,'dreamPlaces')?([3,9].includes(n)?' pw':[2,4,8,10].includes(n)?' pw2':''):'')+(S.nightmare&&S.nightmare.position===n?' dng':''));}
S.players.forEach(p=>{const k=cnt[p.position],[x,y]=pt(p.position),a=(p.position-1)*Math.PI/6,off=(p._i-(k-1)/2)*15;const g=tok(p.id,p.id===myId?'me':'',esc(p.name[0].toUpperCase()),p.color,x+off*Math.cos(a),y+off*Math.sin(a));g.classList.toggle('out',!act(p));});
const ng=document.getElementById('tk_nm');if(S.nightmare){const[x,y]=pt(S.nightmare.position,R+30);tok('nm','nm','☾','#2a0f2e',x,y);}else if(ng)ng.remove();
const nxt=LADDER[Math.min(m.crossings,7)];$('cMain').textContent='✦';$('cSub').textContent=`SLJEDEĆI PRELAZAK +${nxt}`;
/* track */
const mx=S.dawnMax;$('tf').style.width=Math.min(100,m.progress/mx*100)+'%';$('track').querySelectorAll('.mk,.sun').forEach(e=>e.remove());
const sun=document.createElement('i');sun.className='mk sun';sun.style.cssText=`--p:#f3b75d;left:${Math.min(100,S.awakening/mx*100)}%`;sun.textContent='☀';$('track').appendChild(sun);
S.players.forEach(p=>{const e=document.createElement('i');e.className='mk';e.style.cssText=`--p:${p.color};left:${Math.min(100,p.progress/mx*100)}%`;e.textContent=p.name[0].toUpperCase();$('track').appendChild(e);});
$('trackTxt').textContent=`Tvoj SAN marker: ${m.progress} · Svitanje: ${S.awakening} (kad se susretnu, noć je gotova)`;$('dawn').textContent='☀ '+S.awakening;
/* hand */
const hand=m.hand;mv=mv.filter(i=>hand.some(c=>c.id===hand.find(x=>x.id===i)?.id));if(!hand.some(c=>c.id===disc))disc='';if(!hand.some(c=>c.id===over))over='';
$('hand').innerHTML=hand.map(c=>`<div class="cd ${c.special?'sp':''}"><i>✦</i><strong>${c.value}</strong><small>${c.special?'POSEBNA':'KORAK'}</small></div>`).join('')||'<span class="muted small">Ruka je prazna.</span>';
$('handN').textContent=`${m.handCount}/${hmax}`;$('tabBadge').textContent=hand.length;$('deckN').textContent=m.deckCount;$('discN').textContent=m.discardCount;
/* shop */
const tc=has(m,'cheapTrack')?20:24,ok=act(m)&&S.phase==='planning'&&!m.submitted;
const shop=[['one','👣 +1 polje',S.cfg.pay.one],['three','👣👣👣 +3 polja',S.cfg.pay.three],['track','✦ Pomjeri SAN',tc],['awakening','☀ Odgodi svitanje',tc]];
$('shop').innerHTML=shop.map(([k,l,c])=>`<button class="btn" data-pay="${k}" ${ok&&m.clocks>=c?'':'disabled'}>${l}<small>${c} sati</small></button>`).join('')+`<button class="btn" id="bankBtn" style="grid-column:1/-1" ${act(m)&&S.phase==='planning'&&m.runSan>0?'':'disabled'}>◈ Bankiraj ${m.runSan} SAN<small>sigurno, ali nagrade kreću od 1</small></button><button class="btn gold" id="buySp" style="grid-column:1/-1" ${act(m)&&m.clocks>=24?'':'disabled'}>✧ Kupi specijalnu kartu<small>24 sata</small></button>`;
document.querySelectorAll('[data-pay]').forEach(b=>b.onclick=async()=>{const r=await ask('payMove',{code,kind:b.dataset.pay});if(!r.ok)toast(r.error,'bad');});
$('buySp').onclick=buySpecial;$('bankBtn').onclick=async()=>{const r=await ask('bank',{code});r.ok?toast('SAN bankiran.','good'):toast(r.error,'bad');navigator.vibrate?.(30);};
$('specials').innerHTML=m.specials.map(s=>`<div class="sp-card"><b>${esc(s.name)}</b><small>${esc(s.text)}</small>${s.effect==='summon'?`<button class="btn" data-sp="${s.id}">Pozovi Noćnu moru</button>`:s.effect==='ignoreNightmare'?`<button class="btn" data-sp="${s.id}">${s.armed?'Zaštita aktivna · isključi':'Aktiviraj zaštitu'}</button>`:''}</div>`).join('')||'<span class="muted small">Nema specijalnih karata.</span>';
document.querySelectorAll('[data-sp]').forEach(b=>b.onclick=()=>useSpecial(m.specials.find(s=>s.id===b.dataset.sp)));
$('retire').disabled=!ok;
/* players */
$('plist').innerHTML=S.players.map(p=>`<div class="pr ${p.id===myId?'you':''} ${act(p)?'':'off'}"><span class="av" style="--p:${p.color}">${esc(p.name[0].toUpperCase())}</span><div class="info"><b>${esc(p.name)}${p.id===myId?' (ti)':''}</b><small>${p.retired?'Povukao se':p.eliminated?'Eliminisan':`Polje ${p.position} · SAN ${p.progress} ${p.submitted&&S.phase==='planning'?'· ✔ spreman':''}`}</small><div class="hearts">${'♥'.repeat(3-p.hits)+'♡'.repeat(p.hits)}</div></div><div class="sc">${p.banked}<small> ◈</small></div></div>`).join('');
$('nm').classList.toggle('awake',!!S.nightmare);$('nmTxt').textContent=S.nightmare?`Vrsta ${S.nightmare.type} · polje ${S.nightmare.position}`:'Još spava';
$('log').innerHTML=[...S.log].reverse().slice(0,10).map(l=>`<p>${esc(l)}</p>`).join('');
S.log.forEach(l=>{const k=S.round+l;if(seen.has(k))return;seen.add(k);if(/uhvatila|eliminis|probudila|suočio|bankirao|Svitanje/.test(l)){toast(l,/uhvatila|eliminis/.test(l)?'bad':/suočio|bankirao/.test(l)?'good':'');if(/uhvatila/.test(l)&&l.includes(m.name)){document.body.classList.add('shake');setTimeout(()=>document.body.classList.remove('shake'),500);navigator.vibrate?.(200);}}});
renderPlan(m,hmax);
if(fin&&!ended){ended=true;const r=[...S.players].sort((a,b)=>(b.id===S.winner)-(a.id===S.winner)||(b.banked+b.runSan)-(a.banked+a.runSan)),w=S.players.find(p=>p.id===S.winner);
const solo=S.players.filter(p=>!p.bot).length===1,mine=m.banked,stars=mine>=40?5:mine>=25?4:mine>=15?3:mine>=8?2:1,best=Math.max(+localStorage.db_best||0,mine);if(solo)localStorage.db_best=best;$('endT').textContent=w?`Pobjednik: ${w.name}`:'Niko nije sačuvao SAN';$('endR').innerHTML=esc(S.endReason||'')+(solo?`<br><b style="color:var(--gold)">${'★'.repeat(stars)}${'☆'.repeat(5-stars)}</b> · tvoj rezultat ${mine} · rekord ${best}`:'');$('endL').innerHTML=r.map((p,i)=>`<div class="pr"><span class="av" style="--p:${p.color}">${i+1}</span><div class="info"><b>${esc(p.name)}</b><small>SAN ${p.progress} · ${p.hits}/3 hvatanja${p.bot?' · bot':''}</small></div><div class="sc">${p.banked}</div></div>`).join('');$('end').classList.remove('hidden');}}
/* planner */
const power=s=>['','0 kar. · '+dr(1)+' · +1','1 kar. · '+dr(2)+' · +3','2 kar. · '+dr(3)+' · +7'][s];
const dr=s=>{const d=(S&&S.cfg?S.cfg.draw:{1:[1,1],2:[2,0],3:[3,1]})[s];return `vuci ${d[0]}${d[1]?', baci 1':''}`;};
const eff=(a,s)=>a==='Pomjeranje'?`${s-1} ${s===2?'karta':s===1?'karata':'karte'}`:a==='Sati'?`+${[0,1,3,7][s]} sati`:dr(s);
const resetPick=()=>{mv=[];disc='';over='';};
function renderPlan(m,hmax){const lock=m.submitted||S.phase!=='planning'||!act(m);
$('slots').innerHTML=plan.map((a,i)=>`<button class="slot ${a?'fill':''}" data-i="${i}" ${lock?'disabled':''}><b>${i+1}</b>${a?`<div class="ic">${ICON[a]}</div><span>${a}</span><small>${eff(a,i+1)}</small>`:`<span class="muted">Prazno</span><small>${power(i+1)}</small>`}</button>`).join('');
$('chips').innerHTML=lock?'':ACT.filter(a=>!plan.includes(a)).map(a=>`<button class="chip" data-a="${a}">${ICON[a]} ${a}</button>`).join('');
document.querySelectorAll('.slot').forEach(b=>b.onclick=()=>{plan[+b.dataset.i]=null;resetPick();render();});
document.querySelectorAll('.chip').forEach(b=>b.onclick=()=>{const i=plan.indexOf(null);if(i<0)return;plan[i]=b.dataset.a;resetPick();render();});
const mi=plan.indexOf('Pomjeranje')+1,di=plan.indexOf('Izvlačenje')+1,need=mi>1?mi-1:0,nd=S.cfg.draw[di||1][1]>0&&di>0&&m.hand.length>0,dn=di?S.cfg.draw[di][0]:0,ov=di&&m.hand.length+dn-(nd?1:0)-(mi&&mi<di?need:0)>hmax;
const pick=(title,cls,cards,sel,key)=>`<div class="pick"><b>${title}</b><div class="cards">${cards.map(c=>`<button class="cd ${c.special?'sp':''} ${sel.includes(c.id)?'sel':''}" data-k="${key}" data-id="${c.id}"><i>✦</i><strong>${c.value}</strong><small>${c.special?'POSEBNA':'KORAK'}</small></button>`).join('')}</div></div>`;
let h='';if(!lock){if(need)h+=pick(`Odaberi ${need} ${need===1?'kartu':'karte'} za pomjeranje (${mv.length}/${need})`,'',m.hand.filter(c=>c.id!==disc&&c.id!==over),mv,'mv');
if(nd)h+=pick('Odaberi kartu koju bacaš','',m.hand.filter(c=>!mv.includes(c.id)&&c.id!==over),[disc],'disc');
if(ov)h+=pick('Ruka će biti puna — koju bacaš? (neobavezno)','',m.hand.filter(c=>!mv.includes(c.id)&&c.id!==disc),[over],'over');}
$('picks').innerHTML=h;
document.querySelectorAll('[data-k]').forEach(b=>b.onclick=()=>{const id=b.dataset.id,k=b.dataset.k;if(k==='mv'){mv.includes(id)?mv=mv.filter(x=>x!==id):mv.length<need&&mv.push(id);}else if(k==='disc'){disc=disc===id?'':id;}else over=over===id?'':id;renderPlan(m,hmax);});
const full=plan.every(Boolean),ready=full&&mv.length===need&&(!nd||disc);
$('submit').disabled=lock||!ready;$('submit').textContent=m.submitted?'Čekamo ostale…':full?'Potvrdi raspored ↗':'Rasporedi sve tri akcije';
$('wait').textContent=m.submitted?`Potvrđeno ${S.plansSubmitted}/${S.activeCount}`:S.phase==='finished'?'Partija je završena.':act(m)?`Potvrđeno ${S.plansSubmitted}/${S.activeCount}`:'Ne igraš više ovu partiju.';}
$('submit').onclick=async()=>{const r=await ask('submitPlan',{code,order:plan,moves:{Pomjeranje:mv},discards:{Izvlačenje:disc,overflow:over}});if(!r.ok)return toast(r.error,'bad');navigator.vibrate?.(30);render();};
$('retire').onclick=async()=>{const m=me();if(!await dlg('Završiti za večeras?',`<p>Bankiraš ${m.runSan} SAN i više ne igraš ovu partiju (sigurno si izvan opasnosti).</p>`,[{label:'Odustani',val:false},{label:'Bankiraj i povuci se',val:true,cls:'primary'}]))return;const r=await ask('retire',{code});if(!r.ok)toast(r.error,'bad');};
async function buySpecial(){const m=me();let replaceId;if(m.specials.length>=2){replaceId=await dlg('Koju kartu vraćaš u špil?','<p class="muted">Možeš imati najviše 2 specijalne karte.</p>',[...m.specials.map(s=>({label:s.name,val:s.id})),{label:'Odustani',val:null}]);if(!replaceId)return;}
const r=await ask('buySpecial',{code,replaceId});r.ok?toast('Nova karta: '+r.card.name,'good'):toast(r.error,'bad');}
async function useSpecial(s){let choice;if(s.effect==='summon'){choice=await dlg('Pozovi Noćnu moru','<p class="muted">Čime plaćaš?</p>',[{label:'10 sati',val:'clocks'},{label:'2 nebankirana SAN',val:'san'},{label:'Odustani',val:null}]);if(!choice)return;}
const r=await ask('useSpecial',{code,id:s.id,choice});if(!r.ok)toast(r.error,'bad');}
/* sockets */
socket.on('state',s=>{code=s.code;if(s.round!==lastRound){plan=[null,null,null];resetPick();}lastRound=s.round;S=s;if(!myId)myId=TOKEN;
if(s.phase==='lobby'){const m=me();$('lobbyCode').textContent=s.code;code=s.code;$('lobbyPlayers').innerHTML=s.players.map(p=>`<div class="lp" style="margin-top:8px"><span class="av" style="--p:${p.color}">${esc(p.name[0].toUpperCase())}</span><b>${esc(p.name)}</b>${p.id===s.host?'<small class="muted" style="margin-left:auto">DOMAĆIN</small>':''}</div>`).join('');$('start').classList.toggle('hidden',myId!==s.host);$('lobbyHint').textContent=myId===s.host?'Podijeli kod ili link s prijateljima (2–5 igrača).':'Čekamo da domaćin pokrene partiju…';show('lobby');}
else{if($('game').classList.contains('hidden'))show('game');render();}});
socket.on('connect',()=>{myId=TOKEN;});
socket.on('disconnect',()=>toast('Veza prekinuta. Osvježi stranicu.','bad'));
