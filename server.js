const express=require('express'),http=require('http'),{Server}=require('socket.io'),crypto=require('crypto'),path=require('path');
const app=express(),server=http.createServer(app),io=new Server(server);
app.use(express.static(path.join(__dirname,'public')));
app.get('/health',(_,res)=>res.json({ok:true}));

/* ===== BALANS: sve na jednom mjestu ===== */
const CFG={tiles:12,rounds:12,planSec:40,maxPlayers:5,nm2Round:6,fastRound:9,regrow:3,cap:5};
const ACTS=['run','dream','lock','haunt','hide'];
const COLORS=['#ffc857','#5ad1c2','#ff8fb1','#8fb7ff','#b5e86b'];
const BOTS=['Mjesečar','Lunja','Hrkalo','Pidžama'];
const rooms=new Map();
const rnd=n=>Math.floor(Math.random()*n),mod=n=>(n%CFG.tiles+CFG.tiles)%CFG.tiles;
const log=(r,s)=>{r.log.push(s);r.log=r.log.slice(-30);r.events.push(s);};

function mkPlayer(id,name,bot,r){
 const used=r.players.map(p=>p.color);
 return{id,sid:null,connected:true,bot,name:String(name||'Sanjar').slice(0,16),color:COLORS.find(c=>!used.includes(c)),
  pos:0,carry:0,bank:0,catches:0,row:['run','dream','lock','haunt','hide'],pick:null,safe:false};
}
function newRoom(pid,sid,name,bots){
 const code=crypto.randomBytes(3).toString('hex').toUpperCase();
 const r={code,host:pid,players:[],phase:'lobby',round:1,tiles:Array.from({length:CFG.tiles},()=>1+rnd(2)),nms:[],log:[],events:[],reveal:[],deadline:0,timer:null,touched:Date.now()};
 const h=mkPlayer(pid,name,false,r);h.sid=sid;r.players.push(h);
 for(let i=0;i<Math.min(3,bots|0);i++)r.players.push(mkPlayer('bot'+code+i,BOTS[i],true,r));
 rooms.set(code,r);return r;
}
function catchP(r,p,why){p.carry&&log(r,`${p.name} je izgubio ${p.carry} zrnaca (${why}).`);if(!p.carry)log(r,`${p.name} je uhvaćen (${why}).`);p.carry=0;p.catches++;p.caught=true;}
function moveNm(r,nm,steps){
 for(let i=0;i<steps;i++){nm.pos=mod(nm.pos+1);
  for(const p of r.players)if(!p.safe&&!p.caught&&p.pos===nm.pos)catchP(r,p,'Košmar te stigao');}
}
function leader(r,except){return r.players.filter(p=>p!==except).sort((a,b)=>b.carry-a.carry||b.bank-a.bank)[0];}
function resolve(r){
 clearTimeout(r.timer);r.events=[];
 const P=r.players;
 P.forEach(p=>{if(!p.pick)p.pick=p.row[rnd(5)];p.caught=false;p.safe=p.pick==='hide';});
 const plays=P.map(p=>({p,a:p.pick,s:p.row.indexOf(p.pick)+1}));
 r.reveal=plays.map(x=>({id:x.p.id,a:x.a,s:x.s}));
 plays.sort((a,b)=>b.s-a.s||P.indexOf(a.p)-P.indexOf(b.p));
 for(const{p,a,s}of plays){
  if(a==='run'){p.pos=mod(p.pos+s);
   const hit=r.nms.find(n=>n.pos===p.pos);
   if(hit&&!p.safe)catchP(r,p,'utrčao u Košmara');
   else if(r.tiles[p.pos]){p.carry+=r.tiles[p.pos];log(r,`${p.name} trči ${s} i uzima ${r.tiles[p.pos]}.`);r.tiles[p.pos]=0;}
   else log(r,`${p.name} trči ${s}, ali je polje prazno.`);}
  else if(a==='dream'){p.carry+=s;log(r,`${p.name} sanja: +${s} u torbu.`);}
  else if(a==='lock'){const n=Math.min(p.carry,2*s);p.carry-=n;p.bank+=n;log(r,`${p.name} zaključava ${n} u sef.`);}
  else if(a==='hide'){p.carry+=1;log(r,`${p.name} se skriva pod pokrivač.`);}
  else if(a==='haunt'&&r.nms.length){
   const t=leader(r,p);if(!t)continue;
   const nm=r.nms.slice().sort((x,y)=>mod(t.pos-x.pos)-mod(t.pos-y.pos))[0];
   log(r,`${p.name} bode Košmara ${s} polja prema ${t.name}!`);moveNm(r,nm,s);}
 }
 for(const{p,a}of plays){p.row=[a,...p.row.filter(x=>x!==a)];} // Ark Nova: odigrana karta ide na 1, ostale jačaju
 const speed=r.round>=CFG.fastRound?3:2;
 r.nms.forEach(nm=>{log(r,`Košmar jurne ${speed} polja.`);moveNm(r,nm,speed);});
 for(const p of P){if(p.caught){p.pos=mod(r.nms[0]?r.nms[0].pos+6:p.pos+6);}p.pick=null;p.safe=false;}
 for(let i=0;i<CFG.regrow;i++){const t=rnd(CFG.tiles);r.tiles[t]=Math.min(CFG.cap,r.tiles[t]+1);}
 if(r.round===CFG.nm2Round-1){const t=leader(r)||P[0];r.nms.push({pos:mod(t.pos-6)});log(r,'Drugi Košmar se probudio!');}
 if(r.round>=CFG.rounds){r.phase='over';r.deadline=0;log(r,'Zora! Sve u torbi se rasplinulo.');P.forEach(p=>p.carry=0);}
 else{r.round++;startPlan(r,false);}
 emit(r);
}
function botPick(r,p){
 const d=r.nms.length?Math.min(...r.nms.map(n=>mod(p.pos-n.pos))):9,w=[];
 const add=(a,n)=>{for(let i=0;i<n;i++)w.push(a);};
 if(d<=3)add(p.carry>=3?'hide':'run',6);
 if(p.carry>=6)add('lock',8);else if(p.carry>0)add('lock',2);
 add('run',4);add('dream',2);add('haunt',r.nms.length?2:0);
 if(r.round>=CFG.rounds-1&&p.carry>0)add('lock',20);
 return w[rnd(w.length)];
}
function startPlan(r,first){
 r.phase='plan';r.deadline=Date.now()+CFG.planSec*1000;
 r.players.forEach(p=>{p.pick=p.bot?botPick(r,p):null;});
 clearTimeout(r.timer);r.timer=setTimeout(()=>{if(r.phase==='plan')resolve(r);},CFG.planSec*1000+300);
}
function maybeResolve(r){if(r.phase==='plan'&&r.players.every(p=>p.pick))resolve(r);}
function view(r,vid){
 return{code:r.code,host:r.host,phase:r.phase,round:r.round,rounds:CFG.rounds,tiles:r.tiles,nms:r.nms,log:r.log.slice(-14),events:r.events,reveal:r.reveal,deadline:r.deadline,now:Date.now(),
  players:r.players.map(p=>({id:p.id,name:p.name,bot:p.bot,connected:p.connected,color:p.color,pos:p.pos,carry:p.carry,bank:p.bank,catches:p.catches,row:p.row,done:!!p.pick,pick:p.id===vid?p.pick:null}))};
}
function emit(r){r.touched=Date.now();for(const p of r.players)if(p.sid&&!p.bot)io.to(p.sid).emit('state',view(r,p.id));}
function find(pid){for(const r of rooms.values()){const p=r.players.find(x=>x.id===pid);if(p)return{r,p};}return{};}
function leave(pid){
 const{r,p}=find(pid);if(!r)return;
 if(r.phase==='lobby'){r.players=r.players.filter(x=>x!==p);if(r.host===pid){const n=r.players.find(x=>!x.bot);if(n)r.host=n.id;}}
 else{p.bot=true;p.connected=false;p.sid=null;}
 if(!r.players.some(x=>!x.bot)){clearTimeout(r.timer);rooms.delete(r.code);return;}
 emit(r);if(r.phase==='plan')maybeResolve(r);
}
io.on('connection',s=>{
 const pid=String(s.handshake.auth&&s.handshake.auth.token||s.id).slice(0,64);
 const back=find(pid);
 if(back.r&&!back.p.bot){back.p.sid=s.id;back.p.connected=true;s.join(back.r.code);emit(back.r);}
 else if(back.r&&back.p.bot&&back.p.id===pid){back.p.bot=false;back.p.sid=s.id;back.p.connected=true;emit(back.r);}
 s.on('create',({name,bots},cb)=>{leave(pid);const r=newRoom(pid,s.id,name,bots);s.join(r.code);if(bots){r.nms=[{pos:6}];startPlan(r,true);}cb&&cb({ok:true});emit(r);});
 s.on('join',({code,name},cb)=>{const r=rooms.get(String(code||'').toUpperCase());
  if(!r)return cb({ok:false,error:'Soba ne postoji. Provjeri kod.'});
  if(r.players.find(p=>p.id===pid)){return cb({ok:true});}
  if(r.phase!=='lobby')return cb({ok:false,error:'Partija je već počela.'});
  if(r.players.length>=CFG.maxPlayers)return cb({ok:false,error:'Soba je puna.'});
  leave(pid);const p=mkPlayer(pid,name,false,r);p.sid=s.id;r.players.push(p);s.join(r.code);cb({ok:true});emit(r);});
 s.on('start',(_,cb)=>{const{r}=find(pid);if(!r||r.host!==pid||r.phase!=='lobby')return cb&&cb({ok:false});
  while(r.players.length<2){r.players.push(mkPlayer('bot'+r.code+r.players.length,BOTS[r.players.length-1],true,r));}
  r.nms=[{pos:6}];log(r,'Noć počinje. Košmar je na polju 6.');startPlan(r,true);emit(r);cb&&cb({ok:true});});
 s.on('pick',({a},cb)=>{const{r,p}=find(pid);if(!r||r.phase!=='plan'||p.pick||!ACTS.includes(a))return cb&&cb({ok:false});
  p.pick=a;emit(r);maybeResolve(r);cb&&cb({ok:true});});
 s.on('leave',(_,cb)=>{leave(pid);cb&&cb({ok:true});});
 s.on('again',(_,cb)=>{const{r}=find(pid);if(!r||r.host!==pid||r.phase!=='over')return;
  r.phase='lobby';r.round=1;r.nms=[];r.log=[];r.tiles=r.tiles.map(()=>1+rnd(2));
  r.players=r.players.filter(p=>p.connected);
  r.players.forEach(p=>Object.assign(p,{pos:0,carry:0,bank:0,catches:0,row:['run','dream','lock','haunt','hide'],pick:null}));emit(r);cb&&cb({ok:true});});
 s.on('disconnect',()=>{const{r,p}=find(pid);if(!r||p.sid!==s.id)return;p.connected=false;emit(r);
  setTimeout(()=>{if(!p.connected)leave(pid);},60000);});
});
setInterval(()=>{for(const[c,r]of rooms)if(Date.now()-r.touched>3600e3){clearTimeout(r.timer);rooms.delete(c);}},600e3);
const PORT=process.env.PORT||3000;server.listen(PORT,'0.0.0.0',()=>console.log('DO ZORE na portu '+PORT));
