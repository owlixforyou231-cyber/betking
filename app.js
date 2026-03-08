// ╔══════════════════════════════════════════════════════════════╗
// ║          ♛  BetKing v3.0 — Frontend JavaScript              ║
// ╚══════════════════════════════════════════════════════════════╝

const API    = window.location.origin;
const WS_URL = (location.protocol==='https:'?'wss://':'ws://')+location.host;

let ME = null, ws = null;
let slip = [], slipOpen = true;
let chatOpen = false, chatUnread = 0;
let sportFilter = 'all', betsFilter = 'all', lbType = 'balance';
let favs = JSON.parse(localStorage.getItem('bk_favs')||'[]');
let allMatches = [], typingTimeout = null;
let pendingDuel = null;

const RATES = {
  USD:{r:1,s:'$'},EUR:{r:.92,s:'€'},RUB:{r:92,s:'₽'},KZT:{r:450,s:'₸'},
  UAH:{r:38,s:'₴'},BTC:{r:.000016,s:'₿',d:8},ETH:{r:.00028,s:'Ξ',d:6},
  USDT:{r:1,s:'$T'},GBP:{r:.79,s:'£'},JPY:{r:149,s:'¥'},
};
const CHAT_COLORS = ['#f5b82e','#22c55e','#3b82f6','#8b5cf6','#ef4444','#06b6d4','#f97316','#ec4899'];
const AVATARS = ['😊','😎','🤠','👑','🐯','🦁','🐉','🦊','🐺','🤖','👾','💀','🎭','🎯','🃏','⚡','🔥','❄️','🌙','⭐','🍀','💎','🏆','🎰','🦄','🐸','🎪','🔱'];

function fmt(usd, cur='USD') {
  const c = RATES[cur]||RATES.USD;
  const v = usd*(c.r||1);
  if(c.d) return v.toFixed(c.d)+c.s;
  if(['JPY','RUB','KZT'].includes(cur)) return c.s+Math.round(v).toLocaleString('ru');
  return c.s+v.toFixed(2);
}

// ── INIT ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', ()=>{
  mkParticles();
  const saved = localStorage.getItem('bk_me');
  if(saved) { try { ME=JSON.parse(saved); enterApp(); } catch { localStorage.removeItem('bk_me'); } }
});

function mkParticles() {
  const c=document.getElementById('particles'); if(!c) return;
  for(let i=0;i<55;i++){
    const p=document.createElement('div'); p.className='pt';
    p.style.cssText=`left:${Math.random()*100}%;animation-duration:${Math.random()*12+8}s;animation-delay:${Math.random()*14}s;width:${Math.random()*3+1}px;height:${Math.random()*3+1}px;`;
    c.appendChild(p);
  }
}

// ── AUTH ──────────────────────────────────────────────────────────────────────
function authTab(t) {
  document.querySelectorAll('.atab').forEach((b,i)=>b.classList.toggle('active',(i===0&&t==='login')||(i===1&&t==='register')));
  document.getElementById('loginForm').classList.toggle('hidden',t!=='login');
  document.getElementById('regForm').classList.toggle('hidden',t!=='register');
}

async function login() {
  const u=document.getElementById('lUser').value.trim();
  const p=document.getElementById('lPass').value;
  const e=document.getElementById('lErr'); e.textContent='';
  if(!u||!p){e.textContent='Заполните поля';return;}
  try {
    const r=await api('POST','/api/login',{username:u,password:p});
    if(r.error){e.textContent=r.error;return;}
    ME=r.user; localStorage.setItem('bk_me',JSON.stringify(ME)); enterApp();
  } catch { e.textContent='Ошибка соединения'; }
}

async function register() {
  const u=document.getElementById('rUser').value.trim();
  const em=document.getElementById('rEmail').value.trim();
  const p=document.getElementById('rPass').value;
  const pr=document.getElementById('rPromo').value.trim();
  const e=document.getElementById('rErr'),ok=document.getElementById('rOk');
  e.textContent=''; ok.textContent='';
  if(!u||!p){e.textContent='Заполните поля';return;}
  try {
    const r=await api('POST','/api/register',{username:u,email:em,password:p,promo:pr});
    if(r.error){e.textContent=r.error;return;}
    ok.textContent=r.message||'Аккаунт создан!';
    setTimeout(()=>{authTab('login'); document.getElementById('lUser').value=u;},1600);
  } catch { e.textContent='Ошибка соединения'; }
}

function logout() {
  localStorage.removeItem('bk_me'); ME=null;
  if(ws){ws.close();ws=null;}
  slip=[]; chatUnread=0;
  document.getElementById('mainApp').classList.add('hidden');
  document.getElementById('authScreen').classList.remove('hidden');
  document.getElementById('authScreen').classList.add('active');
}

// ── ENTER APP ─────────────────────────────────────────────────────────────────
async function enterApp() {
  document.getElementById('authScreen').classList.replace('active','hidden');
  const app=document.getElementById('mainApp');
  app.classList.remove('hidden'); app.classList.add('active');
  updateHdr();
  await loadMatches();
  buildSportPills();
  renderMatches();
  renderSlip();
  connectWS();
  go('matches');
  const adm=ME?.role==='admin';
  document.getElementById('adminNb').classList.toggle('hidden',!adm);
  document.getElementById('sbAdminBtn').classList.toggle('hidden',!adm);
}

function updateHdr() {
  if(!ME) return;
  const bal=fmt(ME.balance,ME.currency||'USD');
  document.getElementById('hdrBal').textContent=bal;
  document.getElementById('hdrAv').textContent=ME.avatar||'😊';
  document.getElementById('sbAv').textContent=ME.avatar||'😊';
  document.getElementById('sbName').textContent=ME.username;
  document.getElementById('sbRole').textContent=ME.role==='admin'?'👑 Разработчик':'🎯 Игрок';
  document.getElementById('hdrLvl').textContent='Lvl '+(ME.level||1);
}

// ── WS ────────────────────────────────────────────────────────────────────────
function connectWS() {
  if(ws) ws.close();
  ws = new WebSocket(WS_URL);
  const dot=document.getElementById('wsDot');

  ws.onopen=()=>{
    dot.classList.add('on');
    ws.send(JSON.stringify({type:'auth',userId:ME.id}));
  };
  ws.onclose=()=>{ dot.classList.remove('on'); setTimeout(connectWS,3000); };

  ws.onmessage=e=>{
    const m=JSON.parse(e.data);
    switch(m.type) {
      case 'welcome':
        setOnlineCount(m.onlineUsers?.length||0);
        renderChatHistory(m.chatHistory||[]);
        if(m.notifications?.length) showNotifDot(m.notifications.length);
        break;
      case 'chat':          appendChatMsg(m.message); if(!chatOpen){chatUnread++;updChatBadge();} break;
      case 'userJoined':    appendSysMsg(`${m.username} вошёл 👋`); setOnlineCount(m.onlineCount||0); break;
      case 'userLeft':      appendSysMsg(`${m.username} вышел`); setOnlineCount(m.onlineCount||0); break;
      case 'onlineUpdate':  setOnlineCount(m.count||0); break;
      case 'betResult':     onBetResult(m); break;
      case 'bigWin':        showBigWin(m); addRecentWin(m); break;
      case 'bigBet':        toast(`💰 ${m.username} поставил ${fmt(m.amount,'USD')} @ ${m.odds}x`,'info'); break;
      case 'liveUpdate':    applyLive(m.matches||[]); break;
      case 'matchLive':     toast(`🔴 ${m.match?.team1} vs ${m.match?.team2} — в эфире!`,'info'); loadMatches().then(()=>{renderMatches();renderLive();}); break;
      case 'matchesUpdated':loadMatches().then(()=>{renderMatches();renderLive();}); break;
      case 'achievement':   showAchPop(m.achievement); break;
      case 'duelChallenge': showDuelPopup(m); break;
      case 'friendRequest': toast(`👥 ${m.from} хочет добавить вас в друзья!`,'info'); addNotif(`👥 ${m.from} хочет добавить вас в друзья`); break;
      case 'duelStarted':   toast(`⚔️ Дуэль началась с ${m.opponent}!`,'win'); break;
      case 'balanceUpdate': ME.balance=m.newBalance; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); toast(m.reason||'Баланс обновлён','win'); break;
      case 'adminMessage':  showAdminBanner(m.message); break;
      case 'chatCleared':   document.getElementById('chatMsgs').innerHTML=''; appendSysMsg('Чат очищен администратором'); break;
      case 'configUpdate':  break;
      case 'kicked':        logout(); alert(m.reason||'Вас заблокировали'); break;
      case 'typing':        showTyping(m.username); break;
    }
  };
}

function setOnlineCount(n) {
  document.getElementById('onlineNum').textContent=n;
  document.getElementById('chatOnline').textContent=n+' онлайн';
}

// ── API ───────────────────────────────────────────────────────────────────────
async function api(method,path,body) {
  const opts={method,headers:{'Content-Type':'application/json'}};
  if(body) opts.body=JSON.stringify(body);
  const res=await fetch(API+path,opts);
  return res.json();
}
async function refreshMe() {
  if(!ME) return;
  try {
    const u=await api('GET',`/api/user/${ME.id}`);
    if(!u.error){ ME={...ME,...u}; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); }
  } catch{}
}

// ── NAVIGATION ────────────────────────────────────────────────────────────────
function go(name) {
  document.querySelectorAll('.sec').forEach(s=>{s.style.display='none';s.classList.remove('active');});
  const el=document.getElementById('s-'+name);
  if(el){el.style.display='block';el.classList.add('active');}
  document.querySelectorAll('.nb').forEach(b=>b.classList.remove('active'));
  const order=['matches','live','minigames','mybets','leaderboard','tournaments','friends','admin'];
  const idx=order.indexOf(name);
  document.querySelectorAll('.nb')[idx]?.classList.add('active');
  if(name==='profile')     renderProfile();
  if(name==='mybets')      loadMyBets();
  if(name==='leaderboard') loadLb('balance',document.querySelector('.tabs .tab.active'));
  if(name==='tournaments') loadTournaments();
  if(name==='friends')     loadFriends();
  if(name==='admin')       loadAdmin();
  if(name==='promo')       loadPromo();
}

function toggleSidebar(){ document.getElementById('sidebar').classList.toggle('open'); document.getElementById('sbOverlay').classList.toggle('active'); }
function closeSidebar(){ document.getElementById('sidebar').classList.remove('open'); document.getElementById('sbOverlay').classList.remove('active'); }

function toggleChat() {
  chatOpen=!chatOpen;
  document.getElementById('chatPanel').classList.toggle('open',chatOpen);
  document.getElementById('mainContent').style.marginRight=(chatOpen&&window.innerWidth>900)?'295px':'';
  if(chatOpen){chatUnread=0;updChatBadge();scrollChat();}
}
function updChatBadge(){const b=document.getElementById('chatCount');b.classList.toggle('hidden',chatUnread===0);b.textContent=chatUnread>9?'9+':chatUnread;}

function toggleNotifications(){
  const p=document.getElementById('notifPanel');
  p.classList.toggle('hidden');
}
function showNotifDot(n){
  const c=document.getElementById('notifCount');
  c.classList.remove('hidden'); c.textContent=n>9?'9+':n;
}
function addNotif(text){
  const list=document.getElementById('notifList');
  const el=document.createElement('div'); el.className='notif-item';
  el.innerHTML=`<strong>${text}</strong> <span style="color:var(--t3);font-size:.7rem">${new Date().toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'})}</span>`;
  list.prepend(el);
  const cnt=document.getElementById('notifCount');
  cnt.classList.remove('hidden'); cnt.textContent=parseInt(cnt.textContent||0)+1;
}

// ── MATCHES ───────────────────────────────────────────────────────────────────
async function loadMatches() {
  try { allMatches=await api('GET','/api/matches'); } catch{ allMatches=[]; }
}

function buildSportPills() {
  const sports=['all','Футбол','Баскетбол','Теннис','Хоккей','eSports','UFC/MMA','Волейбол','Формула 1','Бокс','Кибербол'];
  const icons={all:'🌍',Футбол:'⚽',Баскетбол:'🏀',Теннис:'🎾',Хоккей:'🏒',eSports:'🎮','UFC/MMA':'🥊',Волейбол:'🏐','Формула 1':'🏎',Бокс:'🥋',Кибербол:'⚡'};
  document.getElementById('sportPills').innerHTML=sports.map(s=>
    `<button class="sp ${s===sportFilter?'active':''}" onclick="setSport('${s}')">${icons[s]||'🎯'} ${s==='all'?'Все':s}</button>`
  ).join('');
}

function setSport(s){ sportFilter=s; buildSportPills(); filterMatches(); }

function filterMatches() {
  let m=allMatches.filter(x=>x.status!=='live'&&x.status!=='finished');
  const q=(document.getElementById('mSearch')?.value||'').toLowerCase();
  const sort=document.getElementById('mSort')?.value||'time';
  const favOnly=document.getElementById('favOnly')?.checked;
  if(sportFilter!=='all') m=m.filter(x=>x.sport===sportFilter);
  if(q) m=m.filter(x=>x.team1.toLowerCase().includes(q)||x.team2.toLowerCase().includes(q)||x.sport.toLowerCase().includes(q));
  if(favOnly) m=m.filter(x=>favs.includes(x.id));
  if(sort==='time')     m.sort((a,b)=>a.startTime-b.startTime);
  if(sort==='sport')    m.sort((a,b)=>a.sport.localeCompare(b.sport));
  if(sort==='odds_lo')  m.sort((a,b)=>a.odds.w1-b.odds.w1);
  if(sort==='odds_hi')  m.sort((a,b)=>b.odds.w1-a.odds.w1);
  renderMatchGrid('matchGrid',m);
}
function renderMatches(){ filterMatches(); }

function renderLive() {
  const live=allMatches.filter(m=>m.isLive||m.status==='live');
  if(!live.length){ document.getElementById('liveGrid').innerHTML='<div class="empty">🔴 Нет live матчей. Появятся автоматически!</div>'; return; }
  renderMatchGrid('liveGrid',live);
}

function renderMatchGrid(id,matches) {
  const c=document.getElementById(id); if(!c) return;
  if(!matches.length){ c.innerHTML='<div class="empty">Матчи не найдены</div>'; return; }
  c.innerHTML=matches.map(mkMatchCard).join('');
}

function mkMatchCard(m) {
  const isFav=favs.includes(m.id);
  const selTypes=slip.filter(i=>i.matchId===m.id).map(i=>i.type);
  const d=new Date(m.startTime);
  const timeStr=m.isLive?'':`${String(d.getDate()).padStart(2,'0')}.${String(d.getMonth()+1).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
  const drawBtn=m.hasDraw?`<button class="ob ${selTypes.includes('draw')?'sel':''}" onclick="togOdd('${m.id}','draw','Ничья',${m.odds.draw})"><span class="ol">X</span><span class="ov">${m.odds.draw?.toFixed(2)}</span></button>`:`<div class="ob" style="opacity:.2;cursor:default"><span class="ol">X</span><span class="ov">—</span></div>`;
  return `<div class="mc ${m.isLive||m.status==='live'?'live-mc':''} ${m.featured?'feat-mc':''}">
    <div class="mc-top">
      <div><span class="mc-sport">${m.sportEmoji} ${m.sport}</span></div>
      <div style="display:flex;align-items:center;gap:5px">
        ${m.featured&&!m.isLive?'<span class="feat-badge">★ ТОП</span>':''}
        ${m.isLive||m.status==='live'?`<span class="live-badge">LIVE ${m.minute?m.minute+"'":''}</span>`:`<span class="mc-time">${timeStr}</span>`}
        <button class="mc-fav ${isFav?'on':''}" onclick="togFav('${m.id}',this)">⭐</button>
      </div>
    </div>
    <div class="mc-teams">
      <div class="mc-team"><div class="mc-flag">${m.flag1}</div><div class="mc-name">${m.team1}</div></div>
      ${m.isLive||m.status==='live'?`<div class="mc-score">${m.score||'0-0'}</div>`:`<div class="mc-vs">VS</div>`}
      <div class="mc-team"><div class="mc-flag">${m.flag2}</div><div class="mc-name">${m.team2}</div></div>
    </div>
    <div class="mc-odds">
      <button class="ob ${selTypes.includes('w1')?'sel':''}" onclick="togOdd('${m.id}','w1','П1: ${m.team1}',${m.odds.w1})"><span class="ol">П1</span><span class="ov">${m.odds.w1.toFixed(2)}</span></button>
      ${drawBtn}
      <button class="ob ${selTypes.includes('w2')?'sel':''}" onclick="togOdd('${m.id}','w2','П2: ${m.team2}',${m.odds.w2})"><span class="ol">П2</span><span class="ov">${m.odds.w2.toFixed(2)}</span></button>
    </div>
    <div class="mc-odds-ex">
      <button class="ob ${selTypes.includes('over')?'sel':''}" onclick="togOdd('${m.id}','over','Тотал Б',${m.odds.over})"><span class="ol">Тотал Б</span><span class="ov">${m.odds.over.toFixed(2)}</span></button>
      <button class="ob ${selTypes.includes('under')?'sel':''}" onclick="togOdd('${m.id}','under','Тотал М',${m.odds.under})"><span class="ol">Тотал М</span><span class="ov">${m.odds.under.toFixed(2)}</span></button>
      <button class="ob ${selTypes.includes('h1')?'sel':''}" onclick="togOdd('${m.id}','h1','Гандикап 1',${m.odds.h1})"><span class="ol">Ганд 1</span><span class="ov">${m.odds.h1.toFixed(2)}</span></button>
    </div>
    ${m.viewers?`<div class="mc-viewers">👁 ${m.viewers.toLocaleString()} зрителей • ${m.league}</div>`:''}
  </div>`;
}

function togFav(id,btn){ const i=favs.indexOf(id); if(i===-1){favs.push(id);btn.classList.add('on');}else{favs.splice(i,1);btn.classList.remove('on');} localStorage.setItem('bk_favs',JSON.stringify(favs)); }

function applyLive(liveMathces) {
  liveMathces.forEach(lm=>{ const m=allMatches.find(x=>x.id===lm.id); if(m){m.score=lm.score;m.minute=lm.minute;m.odds=lm.odds;m.viewers=lm.viewers;} });
  const sec=document.querySelector('.sec.active')?.id;
  if(sec==='s-matches') filterMatches();
  if(sec==='s-live') renderLive();
  buildTicker();
}

function buildTicker() {
  const live=allMatches.filter(m=>m.isLive||m.status==='live');
  if(!live.length) return;
  const inner=live.map(m=>`<span class="tk-item"><span class="tk-match">${m.team1} ${m.score||'0-0'} ${m.team2}</span> <span class="tk-coef">П1:${m.odds.w1.toFixed(2)}</span></span>`).join('');
  document.getElementById('tickerInner').innerHTML=inner+inner;
}

// ── SLIP ──────────────────────────────────────────────────────────────────────
function togOdd(matchId,type,pick,odds) {
  const match=allMatches.find(m=>m.id===matchId); if(!match) return;
  const ei=slip.findIndex(i=>i.matchId===matchId&&i.type===type);
  const main=['w1','draw','w2'];
  if(ei!==-1) slip.splice(ei,1);
  else {
    if(main.includes(type)){ const ci=slip.findIndex(i=>i.matchId===matchId&&main.includes(i.type)); if(ci!==-1) slip.splice(ci,1); }
    slip.push({matchId,type,pick,odds,matchName:`${match.team1} vs ${match.team2}`});
  }
  renderSlip(); filterMatches(); renderLive();
}

function renderSlip() {
  document.getElementById('slipCnt').textContent=slip.length;
  const items=document.getElementById('slipItems');
  if(!slip.length){ items.innerHTML='<div style="text-align:center;color:var(--t2);padding:14px;font-size:.8rem">Выбирайте исходы ↗</div>'; calcSlip(); return; }
  items.innerHTML=slip.map((it,i)=>`<div class="slip-it">
    <div class="sit-info"><div class="sit-match">${it.matchName}</div><div class="sit-pick">${it.pick}</div></div>
    <div style="display:flex;align-items:center;gap:4px"><div class="sit-odds">${it.odds.toFixed(2)}</div><button class="sit-rm" onclick="rmSlip(${i})">✕</button></div>
  </div>`).join('');
  calcSlip();
}
function rmSlip(i){ slip.splice(i,1); renderSlip(); filterMatches(); renderLive(); }
function clearSlip(){ slip=[]; document.getElementById('slipAmt').value=''; renderSlip(); filterMatches(); renderLive(); }
function toggleSlip(){ slipOpen=!slipOpen; document.getElementById('slip').classList.toggle('col',!slipOpen); }
function qa(n){ document.getElementById('slipAmt').value=n; calcSlip(); }
function qmax(){ if(ME) document.getElementById('slipAmt').value=Math.floor(ME.balance); calcSlip(); }
function calcSlip() {
  const to=slip.reduce((a,i)=>a*i.odds,1);
  const amt=parseFloat(document.getElementById('slipAmt')?.value)||0;
  document.getElementById('slipOdds').textContent=to.toFixed(2);
  document.getElementById('slipPot').textContent=fmt(to*amt,ME?.currency||'USD');
}

async function placeBet() {
  if(!ME||!slip.length){toast('Добавьте исходы в купон','error');return;}
  const amount=parseFloat(document.getElementById('slipAmt').value);
  if(isNaN(amount)||amount<=0){toast('Введите сумму','error');return;}
  const totalOdds=slip.reduce((a,i)=>a*i.odds,1);
  try {
    const r=await api('POST','/api/bets/place',{userId:ME.id,items:slip.map(i=>({...i})),amount,totalOdds});
    if(r.error){toast(r.error,'error');return;}
    ME={...ME,...r.user}; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr();
    toast(`✅ Ставка принята! Коэф: ${totalOdds.toFixed(2)}`,'win');
    if(ws) ws.send(JSON.stringify({type:'betPlaced',amount,odds:totalOdds,match:slip[0]?.matchName}));
    clearSlip();
  } catch { toast('Ошибка соединения','error'); }
}

function onBetResult(m) {
  refreshMe();
  if(m.won) {
    toast(`🏆 Выигрыш +${fmt(m.amount,ME?.currency||'USD')}!`,'win');
    if(m.amount>=1000&&ws) ws.send(JSON.stringify({type:'bigWin',amount:m.amount}));
  } else toast('❌ Ставка проиграла','error');
  const sec=document.querySelector('.sec.active')?.id;
  if(sec==='s-mybets') loadMyBets();
}

// ── MY BETS ───────────────────────────────────────────────────────────────────
async function loadMyBets() {
  if(!ME) return;
  try {
    const bets=await api('GET',`/api/bets/${ME.id}`);
    renderBetsSummary(bets);
    const f=betsFilter==='all'?bets:bets.filter(b=>b.status===betsFilter);
    renderBetsList(f);
  } catch{}
}
function betsTab(f,btn){ betsFilter=f; document.querySelectorAll('#betsTabs .tab').forEach(t=>t.classList.remove('active')); btn.classList.add('active'); loadMyBets(); }

function renderBetsSummary(bets) {
  const won=bets.filter(b=>b.status==='won');
  const pend=bets.filter(b=>b.status==='pending');
  const wamt=won.reduce((s,b)=>s+b.potential,0);
  const wag=bets.reduce((s,b)=>s+b.amount,0);
  document.getElementById('betsSummary').innerHTML=`
    <div class="bs-card"><div class="bs-val">${bets.length}</div><div class="bs-lbl">Всего</div></div>
    <div class="bs-card"><div class="bs-val" style="color:var(--gold)">${pend.length}</div><div class="bs-lbl">Ожидают</div></div>
    <div class="bs-card"><div class="bs-val" style="color:var(--green)">${won.length}</div><div class="bs-lbl">Победы</div></div>
    <div class="bs-card"><div class="bs-val" style="color:var(--green)">${fmt(wamt,'USD')}</div><div class="bs-lbl">Выиграно</div></div>
    <div class="bs-card"><div class="bs-val">${fmt(wag,'USD')}</div><div class="bs-lbl">Оборот</div></div>`;
}

function renderBetsList(bets) {
  const c=document.getElementById('betsList');
  if(!bets.length){c.innerHTML='<div class="empty">Ставок нет</div>';return;}
  const cur=ME?.currency||'USD';
  c.innerHTML=bets.map(b=>{
    const picks=(b.items||[]).map(i=>i.pick).join(' + ');
    return `<div class="bet-row">
      <div class="br-inf">
        <div class="br-match">${b.items?.length>1?`🎯 Экспресс (${b.items.length} событий)`:b.items?.[0]?.matchName||'Ставка'}</div>
        <div class="br-pick">Выбор: <span>${picks.substring(0,80)}</span></div>
        <div class="br-time">${new Date(b.placedAt).toLocaleString('ru')}</div>
      </div>
      <div class="br-meta">
        <div class="br-odds">Коэф: ${b.odds.toFixed(2)}</div>
        <div class="br-amt">${fmt(b.amount,cur)}</div>
        ${b.status==='won'?`<div class="br-payout">+${fmt(b.potential,cur)}</div>`:''}
        <div class="br-status ${b.status==='won'?'bs-won':b.status==='lost'?'bs-lost':'bs-pend'}">${b.status==='pending'?'⏳ Ожидает':b.status==='won'?'✅ Выигрыш':'❌ Проигрыш'}</div>
      </div>
    </div>`;
  }).join('');
}

// ── LEADERBOARD ───────────────────────────────────────────────────────────────
async function loadLb(type,btn) {
  lbType=type;
  document.querySelectorAll('#s-leaderboard .tabs .tab').forEach(t=>t.classList.remove('active'));
  btn?.classList.add('active');
  try {
    const users=await api('GET',`/api/leaderboard/${type}`);
    const mdls=['🥇','🥈','🥉'];
    const rc=['g','s','b'];
    document.getElementById('lbList').innerHTML=users.map((u,i)=>{
      let val;
      if(type==='balance') val=fmt(u.balance,'USD');
      else if(type==='wins') val=`${u.wins||0} побед`;
      else if(type==='wagered') val=fmt(u.totalWagered||0,'USD');
      else if(type==='winrate') val=`${Math.round(u.wins/(u.wins+u.losses+1)*100)}%`;
      else if(type==='level') val=`Уровень ${u.level||1}`;
      else if(type==='streak') val=`${u.maxWinStreak||0}🔥`;
      return `<div class="lb-row ${i<3?'top'+(i+1):''} ${u.id===ME?.id?'me':''}">
        <div class="lb-rank ${rc[i]||''}">${mdls[i]||i+1}</div>
        <div class="lb-av">${u.avatar||'😊'}</div>
        <div class="lb-info">
          <div class="lb-nm">${esc(u.username)} ${u.id===ME?.id?'(Вы)':''} ${u.role==='admin'?'👑':''}</div>
          <div class="lb-sub">Lvl ${u.level||1} • ${u.totalBets||0} ставок • ${Math.round(u.wins/(u.wins+u.losses+1)*100)}% WR</div>
        </div>
        <div class="lb-val">${val}</div>
        ${u.id!==ME?.id?`<button class="btn-sm" onclick="challengeUser('${u.id}','${u.username}')">⚔️</button>`:''}
      </div>`;
    }).join('');
  } catch{}
}

// ── TOURNAMENTS ───────────────────────────────────────────────────────────────
async function loadTournaments() {
  try {
    const ts=await api('GET','/api/tournaments');
    const grid=document.getElementById('tourList');
    grid.innerHTML='<div class="tour-grid">'+ts.map(t=>{
      const end=new Date(t.endDate);
      const days=Math.max(0,Math.ceil((end-Date.now())/86400000));
      const joined=t.participants?.includes(ME?.id);
      return `<div class="tour-card">
        <div class="tour-name">${t.icon||'🏆'} ${t.name}</div>
        <div class="tour-desc">${t.description}</div>
        <div class="tour-prize">${fmt(t.prize,'USD')}</div>
        <div class="tour-meta"><span>⏱ ${days} дней</span><span>📊 ${t.type}</span></div>
        <div class="tour-pax">👥 Участников: ${t.participants?.length||0}</div>
        <button class="btn-${joined?'ghost':'gold'} fw" onclick="joinTour('${t.id}',this)">${joined?'✅ Вы участвуете':'🏆 Участвовать'}</button>
        <div class="tour-lb" id="tour_lb_${t.id}"><button class="btn-secondary fw" onclick="loadTourLb('${t.id}')">📊 Таблица</button></div>
      </div>`;
    }).join('')+'</div>';
  } catch{}
}

async function joinTour(id,btn) {
  try {
    await api('POST','/api/tournaments/join',{userId:ME.id,tournamentId:id});
    btn.textContent='✅ Вы участвуете'; btn.className='btn-ghost fw';
    toast('Вы присоединились к турниру!','win');
  } catch{}
}

async function loadTourLb(id) {
  try {
    const lb=await api('GET',`/api/tournaments/leaderboard/${id}`);
    const c=document.getElementById('tour_lb_'+id);
    c.innerHTML=lb.slice(0,5).map((u,i)=>`
      <div class="tour-lb-item">
        <span>${['🥇','🥈','🥉'][i]||i+1}</span>
        <span>${u.avatar||'😊'}</span>
        <span style="flex:1;font-weight:700">${esc(u.username)}</span>
        <span style="color:var(--gold);font-family:var(--mono)">${typeof u.score==='number'?u.score.toFixed(1):u.score}</span>
      </div>`).join('');
  } catch{}
}

// ── FRIENDS ───────────────────────────────────────────────────────────────────
async function loadFriends() {
  try {
    const friends=await api('GET',`/api/friends/${ME.id}`);
    const duels=await api('GET',`/api/duels/${ME.id}`);
    document.getElementById('friendsList').innerHTML=friends.length?friends.map(f=>`
      <div class="friend-item">
        <div class="friend-av">${f.avatar||'😊'}</div>
        <div class="friend-info">
          <div class="friend-nm">${esc(f.username)}</div>
          <div class="friend-status ${f.isOnline?'friend-online':'friend-offline'}">${f.isOnline?'🟢 онлайн':'⚫ офлайн'}</div>
        </div>
        <div class="friend-actions">
          <button class="btn-sm" onclick="challengeUser('${f.id}','${f.username}')">⚔️ Дуэль</button>
          <button class="btn-sm" onclick="viewProfile('${f.username}')">👤</button>
        </div>
      </div>`).join(''):'<div class="empty" style="padding:20px">Друзей пока нет</div>';

    document.getElementById('duelsList').innerHTML=duels.length?duels.map(d=>`
      <div class="duel-item">
        <div class="duel-vs">⚔️ ${esc(d.creatorUsername)} vs ${esc(d.targetUsername||'Ожидает...')}</div>
        <div class="duel-status">Сумма: ${fmt(d.amount,'USD')} • ${d.status==='pending'?'⏳ Ожидает':'🔥 Активна'}</div>
      </div>`).join(''):'<div style="color:var(--t2);font-size:.85rem;padding:10px 0">Нет дуэлей</div>';
  } catch{}
}

async function addFriend() {
  const u=document.getElementById('friendSearch').value.trim();
  const r=document.getElementById('friendAddResult');
  if(!u){r.style.color='var(--red)';r.textContent='Введите логин';return;}
  try {
    const res=await api('POST','/api/friends/add',{userId:ME.id,targetUsername:u});
    if(res.error){r.style.color='var(--red)';r.textContent=res.error;return;}
    r.style.color='var(--green)'; r.textContent=`✅ Запрос отправлен ${u}!`;
    document.getElementById('friendSearch').value='';
    loadFriends();
  } catch{}
}

function challengeUser(targetId,targetUsername) {
  if(!slip.length){toast('Сначала выберите ставку','error');return;}
  const it=slip[0];
  const duelId=crypto.randomUUID?.()??Math.random().toString(36).slice(2);
  if(ws) ws.send(JSON.stringify({type:'duelChallenge',targetId,matchId:it.matchId,matchName:it.matchName,pick:it.pick,odds:it.odds,amount:100,duelId}));
  toast(`⚔️ Вызов отправлен ${targetUsername}!`,'info');
}

function showDuelPopup(m) {
  pendingDuel=m;
  document.getElementById('dpFrom').textContent=m.from;
  document.getElementById('dpDetails').innerHTML=`Матч: ${esc(m.matchName||'')}<br>Ставка: ${esc(m.pick)} @ ${m.odds}<br>Сумма: ${fmt(m.amount||100,'USD')}`;
  document.getElementById('duelPopup').classList.remove('hidden');
  setTimeout(()=>declineDuel(),15000);
}
function acceptDuel() {
  if(!pendingDuel) return;
  if(ws) ws.send(JSON.stringify({type:'duelAccept',fromId:pendingDuel.fromId,fromUsername:pendingDuel.from,duelId:pendingDuel.duelId}));
  api('POST','/api/duels/accept',{userId:ME.id,duelId:pendingDuel.duelId});
  declineDuel(); toast('Дуэль принята!','win');
}
function declineDuel(){ pendingDuel=null; document.getElementById('duelPopup').classList.add('hidden'); }

function viewProfile(username) { toast(`Профиль: @${username}`, 'info'); }

// ── PROFILE ───────────────────────────────────────────────────────────────────
async function renderProfile() {
  await refreshMe(); if(!ME) return;
  const cur=ME.currency||'USD';
  document.getElementById('pAv').textContent=ME.avatar||'😊';
  document.getElementById('pUsername').textContent=ME.username;
  document.getElementById('pEmail').textContent=ME.email||'Не указан';
  document.getElementById('pBadge').textContent=ME.role==='admin'?'👑 Разработчик':'🎯 Игрок';
  document.getElementById('pLvl').textContent=`Уровень ${ME.level||1}`;
  document.getElementById('pBio').value=ME.bio||'';
  const xp=ME.xp||0;
  document.getElementById('xpFill').style.width=`${Math.min(100,(xp%1000)/10)}%`;
  document.getElementById('xpTxt').textContent=`${xp%1000}/1000 XP`;
  document.getElementById('pBal').textContent=fmt(ME.balance,cur);
  document.getElementById('pCurName').textContent=cur;
  document.getElementById('curSel').value=cur;
  const w=ME.wins||0,l=ME.losses||0,t=ME.totalBets||0;
  document.getElementById('statsGrid').innerHTML=[
    [t,'Ставок'],[w,'Победы'],[l,'Поражения'],
    [`${w+l>0?Math.round(w/(w+l)*100):0}%`,'Winrate'],
    [fmt(ME.totalWagered||0,'USD'),'Оборот'],[fmt(ME.totalWon||0,'USD'),'Выиграно'],
  ].map(([v,lb])=>`<div class="st-item"><div class="st-val">${v}</div><div class="st-lbl">${lb}</div></div>`).join('');
  renderAchs();
  // Color pills
  document.getElementById('colorPills').innerHTML=CHAT_COLORS.map(c=>
    `<div class="cp ${ME.chatColor===c?'active':''}" style="background:${c}" onclick="setChatColor('${c}',this)"></div>`
  ).join('');
}

async function saveBio() {
  const bio=document.getElementById('pBio').value;
  try { const r=await api('POST','/api/user/update',{userId:ME.id,bio}); if(r.success){ME={...ME,bio};localStorage.setItem('bk_me',JSON.stringify(ME));toast('Сохранено','win');} } catch{}
}
async function changeCur(c) {
  try { await api('POST','/api/user/update',{userId:ME.id,currency:c}); ME.currency=c; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); renderProfile(); toast(`Валюта: ${c}`,'info'); } catch{}
}
async function doDeposit() {
  const a=parseFloat(document.getElementById('depAmt').value);
  if(isNaN(a)||a<=0){toast('Введите сумму','error');return;}
  try { const r=await api('POST','/api/deposit',{userId:ME.id,amount:a}); if(r.error){toast(r.error,'error');return;} ME.balance=r.newBalance; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); renderProfile(); document.getElementById('depAmt').value=''; toast(`+${fmt(a,ME.currency||'USD')} зачислено!`,'win'); } catch{}
}
async function usePromo() {
  const code=document.getElementById('promoInp').value.trim().toUpperCase();
  const r=document.getElementById('promoRes');
  try { const res=await api('POST','/api/promo/use',{userId:ME.id,code}); if(res.error){r.style.color='var(--red)';r.textContent='❌ '+res.error;return;} r.style.color='var(--green)';r.textContent=`✅ +${fmt(res.bonus,'USD')} зачислено!`; ME.balance=res.newBalance; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); renderProfile(); document.getElementById('promoInp').value=''; } catch{}
}
async function usePromo2() {
  const code=document.getElementById('promoInp2').value.trim().toUpperCase();
  const r=document.getElementById('promoRes2');
  try { const res=await api('POST','/api/promo/use',{userId:ME.id,code}); if(res.error){r.style.color='var(--red)';r.textContent='❌ '+res.error;return;} r.style.color='var(--green)';r.textContent=`✅ +${fmt(res.bonus,'USD')} зачислено!`; ME.balance=res.newBalance; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); document.getElementById('promoInp2').value=''; } catch{}
}
async function setChatColor(c,el) {
  try { await api('POST','/api/user/update',{userId:ME.id,chatColor:c}); ME.chatColor=c; localStorage.setItem('bk_me',JSON.stringify(ME)); document.querySelectorAll('.cp').forEach(e=>e.classList.remove('active')); el.classList.add('active'); toast('Цвет чата обновлён','win'); } catch{}
}

const ACH_DEF=[
  {id:'first_bet',name:'Первая ставка',emoji:'🎯',desc:'Сделать первую ставку'},
  {id:'ten_bets',name:'10 ставок',emoji:'📊',desc:'10 ставок'},
  {id:'fifty_bets',name:'50 ставок',emoji:'🔥',desc:'50 ставок'},
  {id:'hundred_bets',name:'100 ставок',emoji:'💯',desc:'100 ставок'},
  {id:'first_win',name:'Первая победа',emoji:'🏆',desc:'Выиграть первую ставку'},
  {id:'ten_wins',name:'10 побед',emoji:'⭐',desc:'10 побед'},
  {id:'streak3',name:'Серия x3',emoji:'🔱',desc:'3 победы подряд'},
  {id:'streak5',name:'Серия x5',emoji:'⚡',desc:'5 побед подряд'},
  {id:'high_roller',name:'Хайроллер',emoji:'💎',desc:'Оборот $10K+'},
  {id:'whale',name:'Кит',emoji:'🐳',desc:'Оборот $100K+'},
  {id:'millionaire',name:'Миллионер',emoji:'💰',desc:'Баланс $1M+'},
  {id:'lucky',name:'Везунчик',emoji:'🍀',desc:'60%+ WR при 20+ ставках'},
  {id:'express5',name:'Экспресс Мастер',emoji:'🚂',desc:'Выиграть экспресс 5+'},
  {id:'social',name:'Социальный',emoji:'👥',desc:'3+ друзей'},
];
function renderAchs(){
  const unlocked=ME?.achievements||[];
  document.getElementById('achList').innerHTML=ACH_DEF.map(a=>`
    <div class="ach-item ${unlocked.includes(a.id)?'':'locked'}">
      <div class="ach-emo">${a.emoji}</div>
      <div><div class="ach-nm">${a.name} ${unlocked.includes(a.id)?'✅':''}</div><div class="ach-ds">${a.desc}</div></div>
    </div>`).join('');
}
function showAchPop(ach){
  const el=document.getElementById('achPopup');
  document.getElementById('achIcon').textContent=ach.emoji;
  document.getElementById('achName').textContent=ach.name;
  el.classList.remove('hidden');
  setTimeout(()=>el.classList.add('hidden'),4000);
}

// ── PROMO PAGE ────────────────────────────────────────────────────────────────
async function loadPromo() {
  try {
    const promos=await api('GET','/api/promos/public');
    document.getElementById('promoPublicList').innerHTML=promos.map(p=>`
      <div class="promo-item">
        <div><div class="promo-code" onclick="cpPromo('${p.code}')" title="Нажми чтобы скопировать">${p.code}</div><div class="promo-rem">${p.remaining} осталось</div></div>
        <div class="promo-bonus">+${fmt(p.bonus,'USD')}</div>
      </div>`).join('');
  } catch{}
}
function cpPromo(code){ navigator.clipboard?.writeText(code); document.getElementById('promoInp2').value=code; toast(`Промокод ${code} скопирован!`,'info'); }

// ── AVATAR PICKER ─────────────────────────────────────────────────────────────
let selAv=null;
function openAvPicker(){
  selAv=ME?.avatar||'😊';
  document.getElementById('avBody').innerHTML=`<div class="av-grid">${AVATARS.map(a=>`<div class="av-opt ${a===selAv?'sel':''}" onclick="pickAv('${a}',this)">${a}</div>`).join('')}</div><button class="btn-gold fw" style="margin-top:14px" onclick="saveAv()">СОХРАНИТЬ</button>`;
  document.getElementById('overlay').classList.add('show');
  document.getElementById('avModal').classList.add('show');
}
function pickAv(av,el){ selAv=av; document.querySelectorAll('.av-opt').forEach(e=>e.classList.remove('sel')); el.classList.add('sel'); }
async function saveAv(){
  if(!selAv) return;
  try { await api('POST','/api/user/update',{userId:ME.id,avatar:selAv}); ME.avatar=selAv; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); renderProfile(); closeAvModal(); toast('Аватар обновлён!','win'); } catch{}
}
function closeAvModal(){ document.getElementById('overlay').classList.remove('show'); document.getElementById('avModal').classList.remove('show'); }

// ── ADMIN ─────────────────────────────────────────────────────────────────────
async function loadAdmin(){
  if(ME?.role!=='admin') return;
  try{
    const [stats,users,promos]=await Promise.all([
      api('GET',`/api/admin/stats?adminId=${ME.id}`),
      api('POST','/api/admin/users',{adminId:ME.id}),
      api('GET','/api/promos/public'),
    ]);
    document.getElementById('admStats').innerHTML=Object.entries({
      'Игроков':stats.totalUsers,'Онлайн':stats.onlineNow,'Ставок':stats.totalBets,
      'Ожидают':stats.pendingBets,'Оборот':'$'+parseFloat(stats.totalDeposits||0).toFixed(0),
      'Выплаты':'$'+parseFloat(stats.totalPayouts||0).toFixed(0),
      'Доход':'$'+parseFloat(stats.revenue||0).toFixed(0),'Заблок.':stats.bannedUsers,
    }).map(([k,v])=>`<div class="adm-sc"><div class="adm-sv">${v}</div><div class="adm-sl">${k}</div></div>`).join('');
    document.getElementById('admUsers').innerHTML=users.slice(0,25).map(u=>`
      <div class="adm-user">
        <div><div class="adm-unm">${u.avatar||'😊'} ${esc(u.username)} ${u.role==='admin'?'👑':''} ${u.banned?'🚫':''}</div><div class="adm-ubal">${fmt(u.balance,'USD')} • Lvl${u.level||1}</div></div>
        <div class="adm-uacts">
          <button class="btn-sm" onclick="admBan('${u.id}',${!u.banned})">${u.banned?'✅ Разбан':'🚫 Бан'}</button>
          ${u.role!=='admin'?`<button class="btn-sm" onclick="admPromote('${u.id}')">⭐</button>`:''}
          <button class="btn-sm" onclick="admSetBal('${u.id}','${u.username}')">💰</button>
        </div>
      </div>`).join('');
    document.getElementById('admPromos').innerHTML=promos.map(p=>`
      <div class="adm-promo"><span class="promo-code">${p.code}</span><span class="promo-bonus">+${fmt(p.bonus,'USD')}</span><span class="promo-rem">${p.remaining}</span></div>`).join('');
    const c=stats;
    document.getElementById('cfgMin').value=1;document.getElementById('cfgMax').value=200000;document.getElementById('cfgWel').value=150;
  } catch(e){ console.error(e); }
}

async function admCreatePromo(){
  const code=document.getElementById('nc').value.trim().toUpperCase();
  const bonus=document.getElementById('nb').value;
  const maxU=document.getElementById('nu').value;
  if(!code||!bonus){toast('Заполните код и бонус','error');return;}
  try { const r=await api('POST','/api/admin/promo/create',{adminId:ME.id,code,bonus,maxUses:maxU}); if(r.error){toast(r.error,'error');return;} toast(`Промокод ${code} создан!`,'win'); ['nc','nb','nu'].forEach(id=>document.getElementById(id).value=''); loadAdmin(); } catch{}
}
async function admGiveBal(){
  const u=document.getElementById('gbu').value.trim();
  const a=parseFloat(document.getElementById('gba').value);
  const r=document.getElementById('gbResult');
  if(!u||isNaN(a)){r.style.color='var(--red)';r.textContent='Заполните поля';return;}
  try { const res=await api('POST','/api/admin/give-balance',{adminId:ME.id,targetUsername:u,amount:a}); if(res.error){r.style.color='var(--red)';r.textContent=res.error;return;} r.style.color='var(--green)';r.textContent=`✅ Выдано ${fmt(a,'USD')} → ${u}`; } catch{}
}
async function admBan(id,b){ try{ await api('POST','/api/admin/ban',{adminId:ME.id,targetUserId:id,banned:b}); toast(b?'Заблокирован':'Разблокирован','info'); loadAdmin(); }catch{} }
async function admPromote(id){ try{ await api('POST','/api/admin/promote',{adminId:ME.id,targetUserId:id}); toast('Назначен администратором','win'); loadAdmin(); }catch{} }
async function admSetBal(id,name){ const a=prompt(`Новый баланс для ${name}:`); if(!a) return; try{ await api('POST','/api/admin/set-balance',{adminId:ME.id,targetUserId:id,amount:parseFloat(a)}); toast(`Баланс ${name} обновлён`,'win'); loadAdmin(); }catch{} }
async function admBroadcast(){ const msg=document.getElementById('broadMsg').value.trim(); if(!msg) return; try{ await api('POST','/api/admin/broadcast',{adminId:ME.id,message:msg}); toast('Отправлено!','win'); document.getElementById('broadMsg').value=''; }catch{} }
async function admClearChat(){ if(!confirm('Очистить чат?')) return; try{ await api('POST','/api/admin/clear-chat',{adminId:ME.id}); toast('Чат очищен','win'); }catch{} }
async function admGenMatches(){ try{ const r=await api('POST','/api/admin/gen-matches',{adminId:ME.id}); toast(`${r.count} матчей сгенерировано`,'win'); await loadMatches(); renderMatches(); renderLive(); buildTicker(); }catch{} }
async function admResolveAll(){ try{ const r=await api('POST','/api/admin/resolve-all',{adminId:ME.id}); toast(`${r.resolved} ставок завершено`,'win'); }catch{} }
async function admSaveCfg(){ try{ await api('POST','/api/admin/config',{adminId:ME.id,minBet:+document.getElementById('cfgMin').value,maxBet:+document.getElementById('cfgMax').value,welcomeBonus:+document.getElementById('cfgWel').value,chatEnabled:document.getElementById('cfgChat').checked,registrationEnabled:document.getElementById('cfgReg').checked,maintenanceMode:document.getElementById('cfgMaint').checked}); toast('Настройки сохранены','win'); }catch{} }
async function admCreateTour(){ const n=document.getElementById('tn').value.trim(),t=document.getElementById('tt').value,p=document.getElementById('tp').value,d=document.getElementById('td').value; if(!n||!p){toast('Заполните поля','error');return;} try{ await api('POST','/api/admin/create-tournament',{adminId:ME.id,name:n,type:t,prize:+p,description:`Турнир: ${n}`,days:+d||7}); toast('Турнир создан!','win'); ['tn','tp','td'].forEach(id=>document.getElementById(id).value=''); loadTournaments(); }catch{} }

// ── CHAT ──────────────────────────────────────────────────────────────────────
function renderChatHistory(msgs){ const c=document.getElementById('chatMsgs'); c.innerHTML=''; msgs.forEach(m=>appendChatMsg(m,true)); scrollChat(); }
function appendChatMsg(msg,noScroll=false){
  const isMe=msg.username===ME?.username, isAdm=msg.role==='admin';
  const time=new Date(msg.ts).toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'});
  const el=document.createElement('div'); el.className='chat-msg';
  const color=msg.color||'';
  el.innerHTML=`<div class="cm-hdr"><span class="cm-av">${msg.avatar||'😊'}</span><span class="cm-user ${isAdm?'adm':''}" style="${color?`color:${color}`:'}'}">${isMe?'<b>Вы</b>':esc(msg.username)}${isAdm?' 👑':''}</span><span class="cm-time">${time}</span></div><div class="cm-txt">${esc(msg.text)}</div>`;
  document.getElementById('chatMsgs').appendChild(el);
  if(!noScroll) scrollChat();
}
function appendSysMsg(t){ const el=document.createElement('div'); el.className='chat-sys'; el.textContent=t; document.getElementById('chatMsgs').appendChild(el); scrollChat(); }
function scrollChat(){ setTimeout(()=>{ const c=document.getElementById('chatMsgs'); c.scrollTop=c.scrollHeight; },40); }
function sendChat(){ const inp=document.getElementById('chatInput'); const t=inp.value.trim(); if(!t||!ws) return; ws.send(JSON.stringify({type:'chat',text:t})); inp.value=''; }
function onTyping(){ if(ws) ws.send(JSON.stringify({type:'typing'})); }
let typingT=null;
function showTyping(username){ const el=document.getElementById('chatTyping'); el.textContent=`${username} печатает...`; clearTimeout(typingT); typingT=setTimeout(()=>el.textContent='',2500); }

// ── WIN TOASTS / RECENT ───────────────────────────────────────────────────────
function showBigWin(m){ const c=document.getElementById('winToasts'); const el=document.createElement('div'); el.className='win-toast'; el.innerHTML=`🏆 <b>${esc(m.username)}</b> выиграл ${fmt(m.amount,'USD')}!`; c.appendChild(el); setTimeout(()=>el.remove(),4300); }
const rw=[];
function addRecentWin(m){ rw.unshift(m); if(rw.length>6)rw.pop(); document.getElementById('recentWins').innerHTML=rw.map(w=>`<div class="rw-item"><span class="rw-user">${esc(w.username)}</span> +<span class="rw-amt">${fmt(w.amount,'USD')}</span></div>`).join(''); }
function showAdminBanner(msg){ const el=document.createElement('div'); el.className='admin-msg-banner'; el.textContent='📢 '+msg; document.body.appendChild(el); setTimeout(()=>el.remove(),6000); }

// ── MINIGAMES ─────────────────────────────────────────────────────────────────
const MG_NAMES={coin:'🪙 Монетка',dice:'🎲 Кости',slots:'🎰 Слоты',roulette:'🎡 Рулетка',crash:'🚀 Crash',hilo:'🃏 Hi-Lo',plinko:'⚡ Plinko',wheel:'🎪 Колесо',blackjack:'🂡 Блэкджек',mines:'💣 Мины'};

function openMg(game){
  document.getElementById('mgTitle').textContent=MG_NAMES[game]||game;
  document.getElementById('mgBody').innerHTML=getMgHTML(game);
  document.getElementById('overlay').classList.add('show');
  document.getElementById('mgModal').classList.add('show');
  if(game==='crash') initCrash();
  if(game==='roulette') initRoulette();
  if(game==='blackjack') bjInit();
  if(game==='mines') minesInit();
}
function closeModal(){
  document.getElementById('overlay').classList.remove('show');
  document.getElementById('mgModal').classList.remove('show');
  document.getElementById('avModal').classList.remove('show');
  if(crInt){clearInterval(crInt);crInt=null;}
}

const BI=`<div class="mg-bet-row"><div class="field" style="margin:0"><label>Ставка ($)</label><input type="number" id="mgB" value="10" min="1" placeholder="Сумма"></div></div>`;

function getMgHTML(g){
  switch(g){
    case 'coin': return `${BI}<div style="display:flex;gap:8px;margin-bottom:10px"><button class="btn-gold" style="flex:1;width:auto" onclick="mgCoin('h')">🦁 Орёл</button><button class="btn-secondary" style="flex:1" onclick="mgCoin('t')">🏅 Решка</button></div><div id="mgR"></div>`;
    case 'dice': return `${BI}<div style="margin-bottom:10px"><label style="color:var(--t2);font-size:.78rem;text-transform:uppercase;letter-spacing:1px;display:block;margin-bottom:7px">Выберите число</label><div style="display:flex;gap:6px">${[1,2,3,4,5,6].map(n=>`<button class="btn-sm" id="d${n}" onclick="mgDicePick(${n})">${['⚀','⚁','⚂','⚃','⚄','⚅'][n-1]}</button>`).join('')}</div></div><button class="btn-gold fw" onclick="mgDice()">БРОСИТЬ!</button><div id="mgR"></div>`;
    case 'slots': return `${BI}<div class="slots-row"><div class="sr" id="s1">?</div><div class="sr" id="s2">?</div><div class="sr" id="s3">?</div></div><button class="btn-gold fw" onclick="mgSlots()">🎰 КРУТИТЬ</button><div id="mgR"></div>`;
    case 'roulette': return `${BI}<div id="rlC"></div><button class="btn-gold fw" style="margin-top:8px" onclick="mgRl()">🎡 КРУТИТЬ</button><div id="mgR"></div>`;
    case 'crash': return `${BI}<div class="crash-wrap"><div class="crash-mult" id="crM">1.00x</div><div id="crS" style="color:var(--t2);font-size:.8rem;margin-top:4px">Нажмите Старт</div></div><div class="crash-btns"><button class="btn-gold" id="crStart" onclick="mgCrStart()">СТАРТ</button><button class="btn-danger" id="crOut" onclick="mgCrOut()" disabled>ВЫВЕСТИ</button></div><div id="mgR"></div>`;
    case 'hilo': return `${BI}<div class="hilo-card-el" id="hlCard">🂠</div><div id="hlInfo" style="text-align:center;color:var(--t2);margin-bottom:10px">Нажмите «Раздать»</div><button class="btn-gold fw" id="hlDeal" onclick="mgHlDeal()">🃏 РАЗДАТЬ</button><div class="hilo-btns hidden" id="hlBtns"><button class="btn-gold" onclick="mgHl('hi')">⬆ Выше</button><button class="btn-secondary" onclick="mgHl('lo')">⬇ Ниже</button><button class="btn-ghost" onclick="mgHl('eq')">= Равно (x10)</button></div><div id="mgR"></div>`;
    case 'plinko': return `${BI}<div id="plkBall" style="text-align:center;font-size:3rem;margin:12px 0">🔵</div><div class="plinko-row" id="plkRow"></div><button class="btn-gold fw" onclick="mgPlk()">⚡ БРОСИТЬ!</button><div id="mgR"></div>`;
    case 'wheel': return `${BI}<div class="wheel-ico" id="whlIco">🎪</div><button class="btn-gold fw" onclick="mgWhl()">🎪 КРУТИТЬ!</button><div id="mgR"></div>`;
    case 'blackjack': return `${BI}<div id="bjArea"><button class="btn-gold fw" onclick="bjDeal()">🃏 РАЗДАТЬ КАРТЫ</button></div><div id="mgR"></div>`;
    case 'mines': return `${BI}<div class="field"><label>Количество мин (1-20)</label><input type="number" id="minesCount" value="5" min="1" max="20"></div><button class="btn-gold fw" id="minesStart" onclick="minesStart()">💣 НАЧАТЬ</button><div class="mines-info hidden" id="minesInfo"><span>💎 <span id="minesFound">0</span> найдено</span><span>💣 <span id="minesLeft">?</span> мин</span></div><div class="mines-mult hidden" id="minesMult">1.00x</div><div class="mines-grid" id="minesGrid"></div><button class="btn-gold fw hidden" id="minesCashout" onclick="minesCashout()">💰 ВЫВЕСТИ</button><div id="mgR"></div>`;
  }
}

// ── MG COIN ──
function mgCoin(c){ const b=mgB(); if(!b) return; const r=Math.random()<.5?'h':'t'; const w=r===c; setMgR(`<div class="mg-coin">${r==='h'?'🦁':'🏅'}</div><div class="mg-res ${w?'win':'lose'}">${r==='h'?'Орёл':'Решка'}! ${w?'+':'-'}${fmt(b,ME?.currency||'USD')}</div>`,w,b); }

// ── MG DICE ──
let dPick=null;
function mgDicePick(n){ dPick=n; [1,2,3,4,5,6].forEach(i=>document.getElementById('d'+i)?.classList.toggle('active',i===n)); }
function mgDice(){ if(!dPick){toast('Выберите число','error');return;} const b=mgB(); if(!b) return; const r=Math.floor(Math.random()*6)+1; const w=r===dPick; const payout=w?b*5:b; setMgR(`<div class="mg-dice">${['⚀','⚁','⚂','⚃','⚄','⚅'][r-1]}</div><div class="mg-res ${w?'win':'lose'}">${w?`Угадал! x5 +${fmt(b*5,ME?.currency||'USD')}`:`Выпало ${r} — ${fmt(b,ME?.currency||'USD')}`}</div>`,w,b,payout); }

// ── MG SLOTS ──
const SY=['🍒','🍋','🍊','🍇','⭐','💎','7️⃣','🃏','🔔'];
function mgSlots(){ const b=mgB(); if(!b) return; const r=[0,1,2].map(()=>SY[Math.floor(Math.random()*SY.length)]); let f=0; const iv=setInterval(()=>{ ['s1','s2','s3'].forEach((id,i)=>{ const el=document.getElementById(id); if(el) el.textContent=SY[Math.floor(Math.random()*SY.length)]; }); if(++f>14){ clearInterval(iv); r.forEach((s,i)=>{ const el=document.getElementById('s'+(i+1)); if(el) el.textContent=s; }); const w3=r[0]===r[1]&&r[1]===r[2]; const w2=r[0]===r[1]||r[1]===r[2]||r[0]===r[2]; if(w3){ const m=['💎','7️⃣'].includes(r[0])?25:10; ['s1','s2','s3'].forEach(id=>document.getElementById(id)?.classList.add('win-r')); setMgR(`<div class="mg-res win">🎉 ДЖЕКПОТ x${m}! +${fmt(b*m,ME?.currency||'USD')}</div>`,true,b,b*m); } else if(w2){ setMgR(`<div class="mg-res win">Пара! x2 +${fmt(b*2,ME?.currency||'USD')}</div>`,true,b,b*2); } else { setMgR(`<div class="mg-res lose">Нет совпадений — ${fmt(b,ME?.currency||'USD')}</div>`,false,b); } } },65); }

// ── MG ROULETTE ──
const RED_N=[1,3,5,7,9,12,14,16,18,19,21,23,25,27,30,32,34,36];
let rlSel={type:'color',v:'red'};
function initRoulette(){ setTimeout(()=>{ const c=document.getElementById('rlC'); if(!c) return; c.innerHTML=`<div class="rl-col-btns"><button class="rcb r active-c" onclick="rlClr('red',this)">🔴 x2</button><button class="rcb b" onclick="rlClr('black',this)">⚫ x2</button><button class="rcb z" onclick="rlClr('zero',this)">🟢 Зеро x14</button></div><div class="rl-display">${[0,...Array.from({length:36},(_,i)=>i+1)].map(n=>`<div class="rn ${n===0?'zero-n':RED_N.includes(n)?'red-n':'blk-n'}" id="rn_${n}" onclick="rlNum(${n},this)">${n}</div>`).join('')}</div>`; },50); }
function rlClr(c,btn){ rlSel={type:'color',v:c}; document.querySelectorAll('.rcb').forEach(b=>b.classList.remove('active-c')); btn.classList.add('active-c'); document.querySelectorAll('.rn').forEach(n=>n.classList.remove('sel')); }
function rlNum(n,el){ rlSel={type:'number',v:n}; document.querySelectorAll('.rn').forEach(e=>e.classList.remove('sel')); el.classList.add('sel'); document.querySelectorAll('.rcb').forEach(b=>b.classList.remove('active-c')); }
function mgRl(){ const b=mgB(); if(!b) return; const r=Math.floor(Math.random()*37); const rc=r===0?'zero':RED_N.includes(r)?'red':'black'; document.querySelectorAll('.rn').forEach(n=>n.style.opacity='.25'); const we=document.getElementById('rn_'+r); if(we){we.style.opacity='1';we.style.transform='scale(1.25)';we.style.borderColor='var(--gold)';} let w=false,m=1; if(rlSel.type==='color'){w=rlSel.v===rc;m=rlSel.v==='zero'?14:2;}else{w=rlSel.v===r;m=35;} setTimeout(()=>{ setMgR(`<div class="mg-res ${w?'win':'lose'}">Выпало ${r} ${rc==='red'?'🔴':rc==='black'?'⚫':'🟢'}! ${w?`+${fmt(b*m,ME?.currency||'USD')}`:`-${fmt(b,ME?.currency||'USD')}`}</div>`,w,b,w?b*m:b); },550); }

// ── MG CRASH ──
let crInt=null,crActive=false,crBet=0,crMult=1;
function initCrash(){ crMult=1; crActive=false; }
function mgCrStart(){ const b=mgB(); if(!b) return; crBet=b; crMult=1; crActive=true; mgDeduct(b); document.getElementById('crStart').disabled=true; document.getElementById('crOut').disabled=false; document.getElementById('crS').textContent='🚀 Летим!'; document.getElementById('mgR').innerHTML=''; const cp=Math.max(1.01,Math.random()<.45?1+Math.random()*2:1+Math.random()*12); crInt=setInterval(()=>{ crMult+=crMult*.025; const el=document.getElementById('crM'); if(!el){clearInterval(crInt);return;} el.textContent=crMult.toFixed(2)+'x'; el.className='crash-mult'+(crMult>4?' danger':''); if(crMult>=cp){ clearInterval(crInt);crInt=null; if(crActive){ crActive=false; document.getElementById('crM').textContent='💥'; document.getElementById('crM').className='crash-mult danger'; document.getElementById('crS').textContent=`Краш на ${cp.toFixed(2)}x`; document.getElementById('mgR').innerHTML=`<div class="mg-res lose">💥 Краш на ${cp.toFixed(2)}x! -${fmt(crBet,ME?.currency||'USD')}</div>`; document.getElementById('crStart').disabled=false; document.getElementById('crOut').disabled=true; } } },130); }
function mgCrOut(){ if(!crActive) return; clearInterval(crInt);crInt=null; crActive=false; const win=crBet*crMult; document.getElementById('crS').textContent=`Вывод ${crMult.toFixed(2)}x!`; document.getElementById('mgR').innerHTML=`<div class="mg-res win">✅ x${crMult.toFixed(2)}! +${fmt(win,ME?.currency||'USD')}</div>`; document.getElementById('crStart').disabled=false; document.getElementById('crOut').disabled=true; mgCredit(win); toast(`🚀 Вывод ${crMult.toFixed(2)}x! +${fmt(win,ME?.currency||'USD')}`,'win'); }

// ── MG HILO ──
const CV=['A','2','3','4','5','6','7','8','9','10','J','Q','K'],CS2=['♠','♥','♦','♣'];
let hlCur=null;
function mgHlDeal(){ const b=mgB(); if(!b) return; hlCur={v:CV[Math.floor(Math.random()*CV.length)],s:CS2[Math.floor(Math.random()*CS2.length)]}; const red=['♥','♦'].includes(hlCur.s); document.getElementById('hlCard').textContent=hlCur.v+hlCur.s; document.getElementById('hlCard').className='hilo-card-el'+(red?' red':''); document.getElementById('hlInfo').textContent=`Карта: ${hlCur.v}${hlCur.s}. Следующая — больше, меньше?`; document.getElementById('hlDeal').classList.add('hidden'); document.getElementById('hlBtns').classList.remove('hidden'); document.getElementById('mgR').innerHTML=''; }
function mgHl(g){ if(!hlCur) return; const b=mgB(); if(!b) return; const nc={v:CV[Math.floor(Math.random()*CV.length)],s:CS2[Math.floor(Math.random()*CS2.length)]}; const ci=CV.indexOf(hlCur.v),ni=CV.indexOf(nc.v); const w=(g==='hi'&&ni>ci)||(g==='lo'&&ni<ci)||(g==='eq'&&ni===ci); const m=g==='eq'?10:2; const red=['♥','♦'].includes(nc.s); document.getElementById('hlCard').textContent=nc.v+nc.s; document.getElementById('hlCard').className='hilo-card-el'+(red?' red':''); setMgR(`<div class="mg-res ${w?'win':'lose'}">Выпало ${nc.v}${nc.s}! ${w?`+${fmt(b*m,ME?.currency||'USD')}`:`-${fmt(b,ME?.currency||'USD')}`}</div>`,w,b,w?b*m:b); hlCur=nc; }

// ── MG PLINKO ──
function mgPlk(){ const b=mgB(); if(!b) return; const mults=[.1,.2,.5,1,1.5,2,3,5,3,2,1.5,1,.5,.2,.1]; const idx=Math.floor(Math.random()*mults.length); const m=mults[idx]; const r=document.getElementById('plkRow'); r.innerHTML=mults.map((v,i)=>`<div class="pls ${i===idx?'hit':''}" style="background:${v>=2?'rgba(34,197,94,.15)':v>=1?'rgba(245,184,46,.1)':'rgba(239,68,68,.1)'};border-color:${i===idx?'var(--gold)':'var(--brd)'}">${v}x</div>`).join(''); document.getElementById('plkBall').textContent='💥'; const w=m>=1; setTimeout(()=>setMgR(`<div class="mg-res ${w?'win':'lose'}">Слот x${m}! ${w?`+${fmt(b*m-b,ME?.currency||'USD')}`:`-${fmt(b*(1-m),ME?.currency||'USD')}`}</div>`,w,b,b*m),350); }

// ── MG WHEEL ──
const WSEGS=[{l:'x2',m:2},{l:'💀 Краш',m:0},{l:'x1.5',m:1.5},{l:'💀 Краш',m:0},{l:'x5',m:5},{l:'x0.5',m:.5},{l:'x10',m:10},{l:'💀 Краш',m:0}];
const WEMO=['🎯','💀','⭐','💀','💎','🎲','🔥','💀'];
function mgWhl(){ const b=mgB(); if(!b) return; const idx=Math.floor(Math.random()*WSEGS.length); const seg=WSEGS[idx]; const wIco=document.getElementById('whlIco'); wIco.style.animation='none'; setTimeout(()=>{wIco.style.animation='wSpin .8s ease';wIco.textContent=WEMO[idx];},40); const w=seg.m>1; setTimeout(()=>setMgR(`<div class="mg-res ${w?'win':'lose'}">${WEMO[idx]} ${seg.l}! ${w?`+${fmt(b*seg.m-b,ME?.currency||'USD')}`:`-${fmt(b*(1-seg.m),ME?.currency||'USD')}`}</div>`,w,b,b*seg.m),850); }

// ── MG BLACKJACK ──
let bjDeck=[],bjP=[],bjD=[],bjBet=0,bjGoing=false,bjInt=null;
const BJ_V={'A':11,'2':2,'3':3,'4':4,'5':5,'6':6,'7':7,'8':8,'9':9,'10':10,'J':10,'Q':10,'K':10};
function bjMk(){ const d=[]; for(const v of Object.keys(BJ_V)) for(const s of CS2) d.push({v,s}); return d.sort(()=>Math.random()-.5); }
function bjDraw(d){ return d.pop(); }
function bjScore(h){ let s=h.reduce((a,c)=>a+BJ_V[c.v],0); h.filter(c=>c.v==='A').forEach(()=>{if(s>21)s-=10;}); return s; }
function bjCardEl(c,hidden=false){ if(hidden) return `<div class="bj-c back">🂠</div>`; const r=['♥','♦'].includes(c.s); return `<div class="bj-c ${r?'red':''}">${c.v}${c.s}</div>`; }
function bjRender(hd=true){ const ps=bjScore(bjP),ds=hd?'?':bjScore(bjD); document.getElementById('bjArea').innerHTML=`<div style="margin-bottom:10px"><div style="color:var(--t2);font-size:.78rem;margin-bottom:5px">Дилер (${ds}):</div><div class="bj-row">${bjD.map((c,i)=>bjCardEl(c,hd&&i===1)).join('')}</div></div><div style="margin-bottom:10px"><div style="color:var(--t2);font-size:.78rem;margin-bottom:5px">Вы (${ps}):</div><div class="bj-row">${bjP.map(c=>bjCardEl(c)).join('')}</div></div>${bjGoing?`<div class="bj-btns"><button class="btn-gold" style="flex:1;width:auto" onclick="bjHit()">👆 Ещё</button><button class="btn-secondary" style="flex:1" onclick="bjStand()">✋ Стоп</button><button class="btn-danger" style="flex:1" onclick="bjDouble()">x2</button></div>`:''}<div class="bj-score">Ваши очки: ${ps}</div>`; }
function bjInit(){ bjDeck=bjMk(); bjP=[];bjD=[];bjGoing=false; document.getElementById('bjArea').innerHTML=`<button class="btn-gold fw" onclick="bjDeal()">🃏 РАЗДАТЬ КАРТЫ</button>`; }
function bjDeal(){ const b=mgB(); if(!b) return; bjBet=b; mgDeduct(b); bjDeck=bjMk(); bjP=[bjDraw(bjDeck),bjDraw(bjDeck)]; bjD=[bjDraw(bjDeck),bjDraw(bjDeck)]; bjGoing=true; if(bjScore(bjP)===21) bjEnd('bj'); else bjRender(true); }
function bjHit(){ bjP.push(bjDraw(bjDeck)); if(bjScore(bjP)>21) bjEnd('bust'); else bjRender(true); }
function bjStand(){ while(bjScore(bjD)<17) bjD.push(bjDraw(bjDeck)); bjRender(false); bjEnd('stand'); }
function bjDouble(){ bjBet*=2; mgDeduct(bjBet/2); bjP.push(bjDraw(bjDeck)); if(bjScore(bjP)>21) bjEnd('bust'); else bjStand(); }
function bjEnd(r){ bjGoing=false; const ps=bjScore(bjP),ds=bjScore(bjD); let msg='',w=false,pay=bjBet; if(r==='bj'){msg=`🂡 БЛЭКДЖЕК! x2.5`;w=true;pay=bjBet*2.5;} else if(r==='bust'){msg=`💥 Перебор (${ps})!`;} else if(ds>21){msg=`Перебор дилера! +x2`;w=true;pay=bjBet*2;} else if(ps>ds){msg=`Победа! (${ps} vs ${ds})`;w=true;pay=bjBet*2;} else if(ps===ds){msg=`Ничья! Возврат`;w=true;pay=bjBet;} else{msg=`Проигрыш (${ps} vs ${ds})`;} document.getElementById('mgR').innerHTML=`<div class="mg-res ${w?'win':'lose'}">${msg} ${w?`+${fmt(pay,ME?.currency||'USD')}`:``}</div>`; if(w) mgCredit(pay); bjRender(false); setTimeout(bjInit,3000); }

// ── MG MINES ──
let minesData={cells:[],bet:0,found:0,total:0,active:false};
function minesInit(){ document.getElementById('minesGrid').innerHTML=''; }
function minesStart(){
  const b=mgB(); if(!b) return;
  const cnt=Math.min(20,Math.max(1,parseInt(document.getElementById('minesCount').value)||5));
  minesData={cells:Array(25).fill(false),bet:b,found:0,total:cnt,active:true};
  // Place mines
  let placed=0; while(placed<cnt){ const i=Math.floor(Math.random()*25); if(!minesData.cells[i]){minesData.cells[i]=true;placed++;} }
  mgDeduct(b);
  document.getElementById('minesStart').classList.add('hidden');
  document.getElementById('minesInfo').classList.remove('hidden');
  document.getElementById('minesMult').classList.remove('hidden');
  document.getElementById('minesCashout').classList.remove('hidden');
  document.getElementById('minesFound').textContent='0';
  document.getElementById('minesLeft').textContent='?';
  document.getElementById('minesMult').textContent='1.00x';
  document.getElementById('mgR').innerHTML='';
  const g=document.getElementById('minesGrid'); g.innerHTML='';
  for(let i=0;i<25;i++){
    const cell=document.createElement('div'); cell.className='mine-cell';
    cell.textContent=''; cell.dataset.idx=i;
    cell.onclick=()=>minesClick(i,cell);
    g.appendChild(cell);
  }
}
function minesClick(i,cell){
  if(!minesData.active||cell.classList.contains('revealed')) return;
  cell.classList.add('revealed');
  if(minesData.cells[i]){
    // Hit a mine!
    cell.textContent='💣'; cell.classList.add('opened-mine');
    minesData.active=false;
    // Reveal all mines
    document.querySelectorAll('.mine-cell').forEach((c,idx)=>{ if(minesData.cells[idx]){c.textContent='💣';c.classList.add('revealed','opened-mine');} });
    document.getElementById('minesCashout').classList.add('hidden');
    document.getElementById('mgR').innerHTML=`<div class="mg-res lose">💣 Мина! Потеряно ${fmt(minesData.bet,ME?.currency||'USD')}</div>`;
    document.getElementById('minesStart').classList.remove('hidden');
  } else {
    minesData.found++;
    cell.textContent='💎'; cell.classList.add('opened-gem');
    document.getElementById('minesFound').textContent=minesData.found;
    const mult=getMinesMult(minesData.found,minesData.total);
    document.getElementById('minesMult').textContent=mult.toFixed(2)+'x';
  }
}
function getMinesMult(found,mines){ const safe=25-mines; const p=found/safe; return Math.max(1,parseFloat((1+p*mines*0.4*(1+mines/25)).toFixed(2))); }
function minesCashout(){
  if(!minesData.active) return;
  minesData.active=false;
  const mult=getMinesMult(minesData.found,minesData.total);
  const win=minesData.bet*mult;
  mgCredit(win);
  document.getElementById('mgR').innerHTML=`<div class="mg-res win">💰 Вывод! x${mult.toFixed(2)} = +${fmt(win,ME?.currency||'USD')}</div>`;
  document.querySelectorAll('.mine-cell').forEach((c,i)=>{ if(minesData.cells[i]){c.textContent='💣';c.classList.add('revealed','opened-mine');} });
  document.getElementById('minesCashout').classList.add('hidden');
  document.getElementById('minesStart').classList.remove('hidden');
  if(win>=500&&ws) ws.send(JSON.stringify({type:'bigWin',amount:win,match:'Мины 💣'}));
  toast(`💰 Мины: x${mult.toFixed(2)} +${fmt(win,ME?.currency||'USD')}`,'win');
}

// ── MG HELPERS ────────────────────────────────────────────────────────────────
function mgB(){ const b=parseFloat(document.getElementById('mgB')?.value); if(isNaN(b)||b<=0){toast('Введите ставку','error');return 0;} const me=JSON.parse(localStorage.getItem('bk_me')||'{}'); if((me.balance||0)<b){toast('Недостаточно средств','error');return 0;} return b; }
function mgDeduct(a){ ME.balance=Math.max(0,ME.balance-a); localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); api('POST','/api/deposit',{userId:ME.id,amount:-a}).catch(()=>{}); }
function mgCredit(a){ ME.balance+=a; localStorage.setItem('bk_me',JSON.stringify(ME)); updateHdr(); api('POST','/api/deposit',{userId:ME.id,amount:a}).catch(()=>{}); }
function setMgR(html,won,bet,payout){
  document.getElementById('mgR').innerHTML=html;
  if(won){mgCredit(payout||bet);toast(`+${fmt(payout||bet,ME?.currency||'USD')} 🎉`,'win');if((payout||bet)>=1000&&ws) ws.send(JSON.stringify({type:'bigWin',amount:payout||bet,match:'Казино'}));}
  else mgDeduct(bet);
}

// ── TOAST ─────────────────────────────────────────────────────────────────────
function toast(msg,type='info'){
  const c=document.getElementById('toast');
  const el=document.createElement('div'); el.className=`toast-item ${type}`; el.textContent=msg; c.appendChild(el);
  setTimeout(()=>el.remove(),3800);
}

// ── UTILS ─────────────────────────────────────────────────────────────────────
function esc(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }

// ── PERIODIC REFRESH ─────────────────────────────────────────────────────────
setInterval(async()=>{ await loadMatches(); const sec=document.querySelector('.sec.active')?.id; if(sec==='s-matches') filterMatches(); if(sec==='s-live') renderLive(); buildTicker(); },10000);
setInterval(refreshMe,20000);
