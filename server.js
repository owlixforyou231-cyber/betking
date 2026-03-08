/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║          ♛  BetKing v3.0 — MEGA MULTIPLAYER SERVER          ║
 * ║  Node.js + Express + WebSocket + JSON DB                     ║
 * ║  Deploy: Render.com / Railway / ngrok                        ║
 * ╚══════════════════════════════════════════════════════════════╝
 * npm install && node server.js
 */

const express = require('express');
const http    = require('http');
const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const fs   = require('fs');
const path = require('path');
const crypto = require('crypto');

const app    = express();
const server = http.createServer(app);
const wss    = new WebSocket.Server({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─── FILE DB ─────────────────────────────────────────────────────────────────
const DATA = path.join(__dirname, 'data');
if (!fs.existsSync(DATA)) fs.mkdirSync(DATA, { recursive: true });

const db = {
  read:  name => { try { return JSON.parse(fs.readFileSync(path.join(DATA,name+'.json'),'utf8')); } catch { return []; } },
  write: (name, d) => fs.writeFileSync(path.join(DATA,name+'.json'), JSON.stringify(d,null,2)),
  readObj: name => { try { return JSON.parse(fs.readFileSync(path.join(DATA,name+'.json'),'utf8')); } catch { return {}; } },
  writeObj: (name, d) => fs.writeFileSync(path.join(DATA,name+'.json'), JSON.stringify(d,null,2)),
};

const cfg = () => ({ siteName:'BetKing', minBet:1, maxBet:200000, maxWin:1000000, welcomeBonus:150, chatEnabled:true, registrationEnabled:true, maintenanceMode:false, ...db.readObj('config') });
const saveCfg = c => db.writeObj('config', c);

const hash = p => crypto.createHash('sha256').update(p+'bk_salt_v3').digest('hex');

// ─── INIT ────────────────────────────────────────────────────────────────────
function initDB() {
  let users = db.read('users');
  if (!users.find(u => u.username==='admin')) {
    users.push(mkUser({ username:'admin', email:'admin@betking.com', password:hash('admin123'), balance:9999999, role:'admin', avatar:'👑', level:99, xp:99000 }));
    db.write('users', users);
  }
  if (db.read('promos').length === 0) {
    db.write('promos', [
      { id:uuidv4(), code:'WELCOME150',  bonus:150,  maxUses:9999, uses:0, active:true, createdAt:now() },
      { id:uuidv4(), code:'BETKING300',  bonus:300,  maxUses:500,  uses:0, active:true, createdAt:now() },
      { id:uuidv4(), code:'LUCKY777',    bonus:777,  maxUses:777,  uses:0, active:true, createdAt:now() },
      { id:uuidv4(), code:'VIP2000',     bonus:2000, maxUses:50,   uses:0, active:true, createdAt:now() },
      { id:uuidv4(), code:'FREE100',     bonus:100,  maxUses:9999, uses:0, active:true, createdAt:now() },
      { id:uuidv4(), code:'HIGHROLL10K', bonus:10000,maxUses:5,    uses:0, active:true, createdAt:now() },
      { id:uuidv4(), code:'NEWPLAYER',   bonus:250,  maxUses:1000, uses:0, active:true, createdAt:now() },
    ]);
  }
  if (db.read('matches').length === 0) db.write('matches', genMatches());
  if (db.read('tournaments').length === 0) db.write('tournaments', genTournaments());
  if (db.read('friendships').length === 0) db.write('friendships', []);
  if (db.read('duels').length === 0) db.write('duels', []);
  if (!fs.existsSync(path.join(DATA,'chat.json'))) db.write('chat', []);
}

function mkUser(overrides) {
  return {
    id: uuidv4(), username:'', email:'', password:'',
    balance:150, role:'user', currency:'USD',
    registeredAt: now(), lastSeen: now(),
    usedPromos:[], totalBets:0, wins:0, losses:0,
    totalWagered:0, totalWon:0, level:1, xp:0,
    avatar:'😊', bio:'', banned:false, achievements:[],
    friendIds:[], notifications:[],
    winStreak:0, maxWinStreak:0,
    ...overrides
  };
}
const now = () => new Date().toISOString();

// ─── MATCH GENERATOR ──────────────────────────────────────────────────────────
const SPORTS = [
  { name:'Футбол',    emoji:'⚽', league:'Лига Чемпионов', hasDraw:true, teams:[
    ['Реал Мадрид','🇪🇸'],['Барселона','🇪🇸'],['Манчестер Сити','🏴󠁧󠁢󠁥󠁮󠁧󠁿'],['Ливерпуль','🏴󠁧󠁢󠁥󠁮󠁧󠁿'],
    ['Бавария','🇩🇪'],['ПСЖ','🇫🇷'],['Ювентус','🇮🇹'],['Интер','🇮🇹'],
    ['Атлетико','🇪🇸'],['Челси','🏴󠁧󠁢󠁥󠁮󠁧󠁿'],['Арсенал','🏴󠁧󠁢󠁥󠁮󠁧󠁿'],['Аякс','🇳🇱'],
    ['Зенит','🇷🇺'],['ЦСКА','🇷🇺'],['Спартак','🇷🇺'],['Шахтёр','🇺🇦'],
    ['Наполи','🇮🇹'],['Милан','🇮🇹'],['Дортмунд','🇩🇪'],['Лейпциг','🇩🇪'],
  ]},
  { name:'Баскетбол', emoji:'🏀', league:'NBA', hasDraw:false, teams:[
    ['LA Lakers','🇺🇸'],['Golden State','🇺🇸'],['Chicago Bulls','🇺🇸'],['Miami Heat','🇺🇸'],
    ['Boston Celtics','🇺🇸'],['Brooklyn Nets','🇺🇸'],['Dallas Mavericks','🇺🇸'],['Phoenix Suns','🇺🇸'],
    ['Denver Nuggets','🇺🇸'],['Milwaukee Bucks','🇺🇸'],['Sacramento Kings','🇺🇸'],['Toronto Raptors','🇨🇦'],
  ]},
  { name:'Теннис',    emoji:'🎾', league:'ATP Tour', hasDraw:false, teams:[
    ['Джокович','🇷🇸'],['Алькараз','🇪🇸'],['Синнер','🇮🇹'],['Зверев','🇩🇪'],
    ['Надаль','🇪🇸'],['Рублёв','🇷🇺'],['Руне','🇩🇰'],['Циципас','🇬🇷'],
    ['Шелтон','🇺🇸'],['Томми Пол','🇺🇸'],['Монфис','🇫🇷'],['Хачанов','🇷🇺'],
  ]},
  { name:'Хоккей',    emoji:'🏒', league:'КХЛ/NHL', hasDraw:false, teams:[
    ['ЦСКА','🇷🇺'],['СКА','🇷🇺'],['Металлург','🇷🇺'],['Авангард','🇷🇺'],
    ['NY Rangers','🇺🇸'],['Boston Bruins','🇺🇸'],['Colorado','🇺🇸'],['Tampa Bay','🇺🇸'],
    ['Toronto','🇨🇦'],['Vancouver','🇨🇦'],['Pittsburgh','🇺🇸'],['Washington','🇺🇸'],
  ]},
  { name:'eSports',   emoji:'🎮', league:'Major', hasDraw:false, teams:[
    ['NAVI','🇺🇦'],['Team Liquid','🌐'],['FaZe','🌐'],['G2','🇪🇺'],
    ['Astralis','🇩🇰'],['Vitality','🇫🇷'],['T1','🇰🇷'],['Gen.G','🇰🇷'],
    ['Cloud9','🇺🇸'],['NIP','🇸🇪'],['Team Spirit','🇷🇺'],['HEROIC','🇩🇰'],
    ['LOUD','🇧🇷'],['fnatic','🇬🇧'],['Sentinels','🇺🇸'],['100 Thieves','🇺🇸'],
  ]},
  { name:'UFC/MMA',   emoji:'🥊', league:'UFC', hasDraw:false, teams:[
    ['МакГрегор','🇮🇪'],['Махачев','🇷🇺'],['Адесанья','🇳🇿'],['Перейра','🇧🇷'],
    ['Волкановски','🇦🇺'],['Поэтрий','🇦🇺'],['Оливейра','🇧🇷'],['Фигередо','🇲🇽'],
    ['Джонс','🇺🇸'],['Миочич','🇺🇸'],['Руффус','🇧🇷'],['Уиттакер','🇦🇺'],
  ]},
  { name:'Волейбол',  emoji:'🏐', league:'Мировая лига', hasDraw:false, teams:[
    ['Россия','🇷🇺'],['Бразилия','🇧🇷'],['Польша','🇵🇱'],['Франция','🇫🇷'],
    ['Италия','🇮🇹'],['США','🇺🇸'],['Япония','🇯🇵'],['Аргентина','🇦🇷'],
  ]},
  { name:'Формула 1', emoji:'🏎', league:'F1', hasDraw:false, teams:[
    ['Ферстаппен','🇳🇱'],['Хэмилтон','🇬🇧'],['Норрис','🇬🇧'],['Леклер','🇲🇨'],
    ['Перес','🇲🇽'],['Алонсо','🇪🇸'],['Сайнс','🇪🇸'],['Пиастри','🇦🇺'],
    ['Расселл','🇬🇧'],['Риккардо','🇦🇺'],['Цунода','🇯🇵'],['Стролл','🇨🇦'],
  ]},
  { name:'Бокс',      emoji:'🥋', league:'WBC/WBA', hasDraw:true, teams:[
    ['Альварес','🇲🇽'],['Бивол','🇷🇺'],['Фьюри','🇬🇧'],['Джошуа','🇬🇧'],
    ['Усик','🇺🇦'],['Уайлдер','🇺🇸'],['Кроуфорд','🇺🇸'],['Спенс','🇺🇸'],
  ]},
  { name:'Кибербол',  emoji:'⚡', league:'ELeague', hasDraw:false, teams:[
    ['Alpha Team','🌐'],['Beta Squad','🌐'],['Gamma Force','🌐'],['Delta Strike','🌐'],
    ['Epsilon X','🌐'],['Zeta Core','🌐'],['Eta United','🌐'],['Theta Prime','🌐'],
  ]},
];

function rnd(min,max) { return parseFloat((Math.random()*(max-min)+min).toFixed(2)); }
function pick(arr) { return arr[Math.floor(Math.random()*arr.length)]; }
function shuffle(arr) { return [...arr].sort(()=>Math.random()-.5); }

function genMatches() {
  const matches = [];
  const nowMs = Date.now();
  SPORTS.forEach(sport => {
    const teams = shuffle(sport.teams);
    for (let i=0; i<teams.length-1; i+=2) {
      for (let rep=0; rep<4; rep++) {
        const t1 = teams[i], t2 = teams[(i+1+rep)%teams.length];
        if (t1[0]===t2[0]) continue;
        const daysAhead = Math.floor(Math.random()*14);
        const isLive = daysAhead===0 && Math.random()<0.2;
        const st = nowMs + daysAhead*86400000 + Math.floor(Math.random()*57600000);
        matches.push({
          id: uuidv4(),
          sport: sport.name, sportEmoji: sport.emoji, league: sport.league,
          hasDraw: sport.hasDraw,
          team1:t1[0], flag1:t1[1], team2:t2[0], flag2:t2[1],
          startTime: st, isLive, status: isLive?'live':'upcoming',
          score: isLive ? `${Math.floor(Math.random()*4)}-${Math.floor(Math.random()*4)}` : null,
          minute: isLive ? Math.floor(Math.random()*85)+1 : null,
          odds: {
            w1:   rnd(1.25,4.8),
            draw: sport.hasDraw ? rnd(2.5,5.5) : null,
            w2:   rnd(1.25,4.8),
            over: rnd(1.55,2.3),
            under:rnd(1.55,2.3),
            h1:   rnd(1.65,2.4),
            h2:   rnd(1.65,2.4),
          },
          viewers: Math.floor(Math.random()*8000)+200,
          featured: Math.random()<0.08,
        });
      }
    }
  });
  return matches;
}

function genTournaments() {
  return [
    { id:uuidv4(), name:'🏆 Чемпион BetKing', type:'balance', prize:25000,
      description:'Кто наберёт наибольший баланс за неделю', icon:'🏆',
      startDate:now(), endDate:new Date(Date.now()+7*86400000).toISOString(),
      participants:[], active:true, prizeDistribution:[50,30,20] },
    { id:uuidv4(), name:'🎯 Снайпер', type:'winrate', prize:10000,
      description:'Лучший % побед среди игроков с 10+ ставками', icon:'🎯',
      startDate:now(), endDate:new Date(Date.now()+14*86400000).toISOString(),
      participants:[], active:true, prizeDistribution:[60,25,15] },
    { id:uuidv4(), name:'🎰 Казино Кинг', type:'minigames', prize:5000,
      description:'Максимальный выигрыш в мини-играх за неделю', icon:'🎰',
      startDate:now(), endDate:new Date(Date.now()+7*86400000).toISOString(),
      participants:[], active:true, prizeDistribution:[50,30,20] },
    { id:uuidv4(), name:'🔥 Экспресс Мастер', type:'express', prize:8000,
      description:'Сыграй 5 экспрессов по 5+ событий', icon:'🔥',
      startDate:now(), endDate:new Date(Date.now()+30*86400000).toISOString(),
      participants:[], active:true, prizeDistribution:[60,25,15] },
    { id:uuidv4(), name:'💰 Хайроллер', type:'wagered', prize:15000,
      description:'Наибольший суммарный оборот ставок', icon:'💰',
      startDate:now(), endDate:new Date(Date.now()+30*86400000).toISOString(),
      participants:[], active:true, prizeDistribution:[50,30,20] },
  ];
}

// ─── WS CLIENTS ───────────────────────────────────────────────────────────────
const clients = new Map();   // ws → { userId, username, avatar, role }
const chatHistory = [];      // rolling 200

function broadcast(type, data, excludeWs=null) {
  const msg = JSON.stringify({type,...data});
  wss.clients.forEach(ws => { if(ws!==excludeWs && ws.readyState===WebSocket.OPEN) ws.send(msg); });
}
function sendTo(ws, type, data) {
  if(ws && ws.readyState===WebSocket.OPEN) ws.send(JSON.stringify({type,...data}));
}
function sendToUser(userId, type, data) {
  for(const [ws,c] of clients) { if(c.userId===userId) { sendTo(ws,type,data); break; } }
}
function getOnline() { return [...new Set([...clients.values()].map(c=>c.username).filter(Boolean))]; }

// ─── WS HANDLER ───────────────────────────────────────────────────────────────
wss.on('connection', ws => {
  clients.set(ws, { userId:null, username:null, avatar:'😊', role:'user' });

  ws.on('message', raw => {
    let msg; try { msg=JSON.parse(raw); } catch { return; }
    const client = clients.get(ws);

    switch(msg.type) {

      case 'auth': {
        const users = db.read('users');
        const user = users.find(u=>u.id===msg.userId);
        if(!user||user.banned) return;
        clients.set(ws, { userId:user.id, username:user.username, avatar:user.avatar||'😊', role:user.role });
        user.lastSeen = now();
        db.write('users',users);
        // Load notifications
        const notifs = user.notifications||[];
        sendTo(ws,'welcome',{
          onlineUsers: getOnline(),
          chatHistory: chatHistory.slice(-80),
          serverTime: Date.now(),
          notifications: notifs.slice(-10),
          config: cfg(),
        });
        broadcast('userJoined',{ username:user.username, onlineCount:clients.size, avatar:user.avatar||'😊' }, ws);
        broadcast('onlineUpdate',{ users:getOnline(), count:clients.size });
        break;
      }

      case 'chat': {
        if(!client.userId) return;
        const config = cfg();
        if(!config.chatEnabled) return;
        const text = String(msg.text||'').trim().replace(/<[^>]*>/g,'').substring(0,300);
        if(!text) return;
        const users = db.read('users');
        const user = users.find(u=>u.id===client.userId);
        const chatMsg = {
          id:uuidv4(), username:client.username, avatar:user?.avatar||'😊',
          role:user?.role||'user', text, ts:Date.now(),
          color: user?.chatColor||null,
        };
        chatHistory.push(chatMsg);
        if(chatHistory.length>200) chatHistory.shift();
        broadcast('chat',{message:chatMsg});
        break;
      }

      case 'betPlaced': {
        if(!client.userId||!msg.amount) return;
        if(msg.amount>=1000) {
          broadcast('bigBet',{
            username:client.username, avatar:client.avatar,
            amount:msg.amount, odds:msg.odds, match:msg.match,
          });
        }
        break;
      }

      case 'bigWin': {
        if(!client.userId) return;
        broadcast('bigWin',{
          username:client.username, avatar:client.avatar,
          amount:msg.amount, match:msg.match||'Казино',
        });
        break;
      }

      case 'friendRequest': {
        if(!client.userId) return;
        sendToUser(msg.targetId,'friendRequest',{ from:client.username, fromId:client.userId, fromAvatar:client.avatar });
        // Save notification
        const users=db.read('users');
        const tidx=users.findIndex(u=>u.id===msg.targetId);
        if(tidx!==-1){
          users[tidx].notifications=users[tidx].notifications||[];
          users[tidx].notifications.push({ type:'friend_request', from:client.username, fromId:client.userId, ts:Date.now() });
          db.write('users',users);
        }
        break;
      }

      case 'friendAccept': {
        if(!client.userId) return;
        const users=db.read('users');
        const meIdx=users.findIndex(u=>u.id===client.userId);
        const theyIdx=users.findIndex(u=>u.id===msg.fromId);
        if(meIdx!==-1&&theyIdx!==-1){
          users[meIdx].friendIds=users[meIdx].friendIds||[];
          users[theyIdx].friendIds=users[theyIdx].friendIds||[];
          if(!users[meIdx].friendIds.includes(msg.fromId)) users[meIdx].friendIds.push(msg.fromId);
          if(!users[theyIdx].friendIds.includes(client.userId)) users[theyIdx].friendIds.push(client.userId);
          db.write('users',users);
          sendToUser(msg.fromId,'friendAccepted',{ by:client.username, byId:client.userId });
        }
        break;
      }

      case 'duelChallenge': {
        if(!client.userId) return;
        sendToUser(msg.targetId,'duelChallenge',{
          from:client.username, fromId:client.userId, fromAvatar:client.avatar,
          matchId:msg.matchId, matchName:msg.matchName,
          pick:msg.pick, odds:msg.odds, amount:msg.amount,
          duelId: msg.duelId||uuidv4(),
        });
        break;
      }

      case 'duelAccept': {
        if(!client.userId) return;
        // Both players accept duel
        sendToUser(msg.fromId,'duelStarted',{ duelId:msg.duelId, opponent:client.username });
        sendTo(ws,'duelStarted',{ duelId:msg.duelId, opponent:msg.fromUsername });
        break;
      }

      case 'ping': sendTo(ws,'pong',{ts:Date.now()}); break;

      case 'getOnline': sendTo(ws,'onlineUpdate',{users:getOnline(),count:clients.size}); break;

      case 'typing': broadcast('typing',{username:client.username},ws); break;
    }
  });

  ws.on('close', ()=>{
    const c=clients.get(ws);
    if(c?.username) broadcast('userLeft',{username:c.username,onlineCount:Math.max(0,clients.size-1)});
    clients.delete(ws);
    broadcast('onlineUpdate',{users:getOnline(),count:clients.size});
  });
});

// ─── HELPERS ─────────────────────────────────────────────────────────────────
function safe(user) { const {password:_,...u}=user; return u; }

function requireAuth(req,res,next) {
  const uid = req.body?.userId||req.query?.userId;
  const users=db.read('users');
  const u=users.find(x=>x.id===uid);
  if(!u||u.banned) return res.json({error:'Не авторизован'});
  req.user=u; req.users=users; next();
}
function requireAdmin(req,res,next) {
  const uid=req.body?.adminId||req.query?.adminId;
  const users=db.read('users');
  const u=users.find(x=>x.id===uid);
  if(!u||u.role!=='admin') return res.json({error:'Нет доступа'});
  req.user=u; req.users=users; next();
}

const ACHIEVEMENTS_DEF = [
  { id:'first_bet',     name:'Первая ставка',   emoji:'🎯', desc:'Сделать первую ставку' },
  { id:'ten_bets',      name:'10 ставок',        emoji:'📊', desc:'Сделать 10 ставок' },
  { id:'fifty_bets',    name:'50 ставок',        emoji:'🔥', desc:'Сделать 50 ставок' },
  { id:'hundred_bets',  name:'100 ставок',       emoji:'💯', desc:'Сделать 100 ставок' },
  { id:'first_win',     name:'Первая победа',    emoji:'🏆', desc:'Выиграть первую ставку' },
  { id:'ten_wins',      name:'10 побед',         emoji:'⭐', desc:'Выиграть 10 ставок' },
  { id:'streak3',       name:'Серия x3',         emoji:'🔱', desc:'3 победы подряд' },
  { id:'streak5',       name:'Серия x5',         emoji:'⚡', desc:'5 побед подряд' },
  { id:'high_roller',   name:'Хайроллер',        emoji:'💎', desc:'Оборот $10,000+' },
  { id:'whale',         name:'Кит',              emoji:'🐳', desc:'Оборот $100,000+' },
  { id:'millionaire',   name:'Миллионер',        emoji:'💰', desc:'Баланс $1,000,000+' },
  { id:'lucky',         name:'Везунчик',         emoji:'🍀', desc:'60%+ winrate при 20+ ставках' },
  { id:'express5',      name:'Экспресс Мастер',  emoji:'🚂', desc:'Выиграть экспресс из 5+' },
  { id:'social',        name:'Социальный',       emoji:'👥', desc:'Добавить 3 друзей' },
  { id:'tournament1',   name:'Финалист',         emoji:'🏅', desc:'Войти в топ-3 турнира' },
];

function checkAndAwardAchievements(user) {
  const has = user.achievements||[];
  const newOnes = [];
  const check = (id, cond) => { if(!has.includes(id)&&cond) { has.push(id); newOnes.push(id); } };

  check('first_bet',    user.totalBets>=1);
  check('ten_bets',     user.totalBets>=10);
  check('fifty_bets',   user.totalBets>=50);
  check('hundred_bets', user.totalBets>=100);
  check('first_win',    user.wins>=1);
  check('ten_wins',     user.wins>=10);
  check('streak3',      (user.winStreak||0)>=3);
  check('streak5',      (user.winStreak||0)>=5);
  check('high_roller',  (user.totalWagered||0)>=10000);
  check('whale',        (user.totalWagered||0)>=100000);
  check('millionaire',  user.balance>=1000000);
  check('lucky',        user.totalBets>=20 && user.wins/(user.wins+user.losses+1)>=0.6);
  check('social',       (user.friendIds||[]).length>=3);

  user.achievements = has;
  if(newOnes.length) {
    newOnes.forEach(id => {
      const def = ACHIEVEMENTS_DEF.find(a=>a.id===id);
      if(def) sendToUser(user.id,'achievement',{achievement:def});
    });
  }
  return newOnes;
}

// ─── REST API ────────────────────────────────────────────────────────────────

// REGISTER
app.post('/api/register', (req,res) => {
  const config=cfg();
  if(config.maintenanceMode) return res.json({error:'Сайт на техобслуживании'});
  if(!config.registrationEnabled) return res.json({error:'Регистрация закрыта'});
  const {username,email,password,promo} = req.body||{};
  if(!username||!password) return res.json({error:'Заполните поля'});
  if(!/^[a-zA-Z0-9_а-яА-Я]{3,20}$/.test(username)) return res.json({error:'Логин: 3-20 символов, буквы/цифры/_'});
  if(password.length<6) return res.json({error:'Пароль минимум 6 символов'});

  const users=db.read('users');
  if(users.find(u=>u.username.toLowerCase()===username.toLowerCase()))
    return res.json({error:'Этот логин уже занят'});

  let startBonus=0, promoMsg='';
  if(promo) {
    const promos=db.read('promos');
    const pi=promos.findIndex(p=>p.code===promo.toUpperCase()&&p.active&&p.uses<p.maxUses);
    if(pi!==-1) { startBonus=promos[pi].bonus; promos[pi].uses++; db.write('promos',promos); promoMsg=` + бонус $${startBonus}`; }
  }

  const user = mkUser({ username, email:email||'', password:hash(password), balance:config.welcomeBonus+startBonus });
  if(promo&&startBonus) user.usedPromos.push(promo.toUpperCase());
  users.push(user);
  db.write('users',users);

  res.json({ success:true, user:safe(user), message:`Добро пожаловать!${promoMsg}` });
});

// LOGIN
app.post('/api/login', (req,res) => {
  const {username,password}=req.body||{};
  const users=db.read('users');
  const user=users.find(u=>u.username.toLowerCase()===username?.toLowerCase());
  if(!user||user.password!==hash(password)) return res.json({error:'Неверный логин или пароль'});
  if(user.banned) return res.json({error:'Аккаунт заблокирован. Обратитесь к администратору'});
  const idx=users.findIndex(u=>u.id===user.id);
  users[idx].lastSeen=now(); db.write('users',users);
  res.json({success:true, user:safe(users[idx])});
});

// MATCHES
app.get('/api/matches', (req,res) => {
  let matches=db.read('matches').filter(m=>m.status!=='finished');
  const {sport,status,search,featured}=req.query;
  if(sport&&sport!=='all') matches=matches.filter(m=>m.sport===sport);
  if(status==='live') matches=matches.filter(m=>m.isLive||m.status==='live');
  if(featured==='1') matches=matches.filter(m=>m.featured);
  if(search) { const q=search.toLowerCase(); matches=matches.filter(m=>m.team1.toLowerCase().includes(q)||m.team2.toLowerCase().includes(q)||m.sport.toLowerCase().includes(q)); }
  res.json(matches);
});

// PLACE BET
app.post('/api/bets/place', (req,res) => {
  const {userId,items,amount,totalOdds}=req.body||{};
  const config=cfg();
  if(!userId||!items?.length||!amount) return res.json({error:'Неверные данные'});
  if(+amount<config.minBet) return res.json({error:`Минимальная ставка $${config.minBet}`});
  if(+amount>config.maxBet) return res.json({error:`Максимальная ставка $${config.maxBet}`});

  const users=db.read('users');
  const idx=users.findIndex(u=>u.id===userId);
  if(idx===-1) return res.json({error:'Пользователь не найден'});
  const user=users[idx];
  if(user.balance<+amount) return res.json({error:'Недостаточно средств'});

  const potential=parseFloat((+amount * +totalOdds).toFixed(2));
  if(potential>config.maxWin) return res.json({error:`Максимальный выигрыш $${config.maxWin}`});

  const bet={
    id:uuidv4(), userId, username:user.username,
    items, amount:+amount, odds:+totalOdds,
    potential, status:'pending',
    currency:user.currency||'USD',
    placedAt:now(),
    isExpress: items.length>1,
  };

  users[idx].balance-=+amount;
  users[idx].totalBets=(users[idx].totalBets||0)+1;
  users[idx].totalWagered=(users[idx].totalWagered||0)+amount;
  users[idx].xp=(users[idx].xp||0)+Math.floor(+amount/5);
  users[idx].level=Math.floor(users[idx].xp/1000)+1;
  checkAndAwardAchievements(users[idx]);
  db.write('users',users);

  const bets=db.read('bets');
  bets.unshift(bet);
  db.write('bets',bets);

  const delay=Math.floor(Math.random()*35000)+8000;
  setTimeout(()=>resolveBet(bet.id), delay);

  res.json({success:true, bet, newBalance:users[idx].balance, user:safe(users[idx])});
});

function resolveBet(betId) {
  const bets=db.read('bets');
  const idx=bets.findIndex(b=>b.id===betId);
  if(idx===-1||bets[idx].status!=='pending') return;

  // Win probability decreases for express
  const items=bets[idx].items||[];
  const baseWin = items.length>3 ? 0.30 : items.length>1 ? 0.38 : 0.45;
  const won=Math.random()<baseWin;

  bets[idx].status=won?'won':'lost';
  bets[idx].resolvedAt=now();
  db.write('bets',bets);

  const users=db.read('users');
  const uidx=users.findIndex(u=>u.id===bets[idx].userId);
  if(uidx===-1) return;

  if(won) {
    users[uidx].balance+=bets[idx].potential;
    users[uidx].wins=(users[uidx].wins||0)+1;
    users[uidx].totalWon=(users[uidx].totalWon||0)+bets[idx].potential;
    users[uidx].winStreak=(users[uidx].winStreak||0)+1;
    users[uidx].maxWinStreak=Math.max(users[uidx].maxWinStreak||0, users[uidx].winStreak);
    if(bets[idx].isExpress&&items.length>=5) { users[uidx].achievements=users[uidx].achievements||[]; if(!users[uidx].achievements.includes('express5')) { users[uidx].achievements.push('express5'); sendToUser(bets[idx].userId,'achievement',{achievement:ACHIEVEMENTS_DEF.find(a=>a.id==='express5')}); } }
  } else {
    users[uidx].losses=(users[uidx].losses||0)+1;
    users[uidx].winStreak=0;
  }
  checkAndAwardAchievements(users[uidx]);
  db.write('users',users);

  sendToUser(bets[idx].userId,'betResult',{
    betId, won, amount:bets[idx].potential,
    newBalance:users[uidx].balance,
    betAmount:bets[idx].amount,
  });

  if(won&&bets[idx].potential>=500) {
    broadcast('bigWin',{
      username:bets[idx].username,
      amount:bets[idx].potential,
      odds:bets[idx].odds,
      match:items[0]?.matchName||'Ставка',
    });
  }
}

// GET BETS
app.get('/api/bets/:userId', (req,res) => {
  res.json(db.read('bets').filter(b=>b.userId===req.params.userId));
});

// USER
app.get('/api/user/:id', (req,res) => {
  const u=db.read('users').find(x=>x.id===req.params.id);
  if(!u) return res.json({error:'Not found'});
  res.json(safe(u));
});

app.post('/api/user/update', (req,res) => {
  const {userId,currency,avatar,bio,chatColor}=req.body||{};
  const users=db.read('users');
  const idx=users.findIndex(u=>u.id===userId);
  if(idx===-1) return res.json({error:'Not found'});
  if(currency) users[idx].currency=currency;
  if(avatar)   users[idx].avatar=avatar;
  if(bio!==undefined) users[idx].bio=bio.substring(0,300);
  if(chatColor) users[idx].chatColor=chatColor;
  db.write('users',users);
  res.json({success:true,user:safe(users[idx])});
});

app.post('/api/deposit', (req,res) => {
  const {userId,amount}=req.body||{};
  if(!userId||!amount) return res.json({error:'Bad request'});
  const users=db.read('users');
  const idx=users.findIndex(u=>u.id===userId);
  if(idx===-1) return res.json({error:'Not found'});
  const a=parseFloat(amount);
  if(isNaN(a)||Math.abs(a)>2000000) return res.json({error:'Invalid amount'});
  users[idx].balance=Math.max(0,users[idx].balance+a);
  db.write('users',users);
  res.json({success:true,newBalance:users[idx].balance});
});

// PROMO
app.post('/api/promo/use', (req,res) => {
  const {userId,code}=req.body||{};
  const users=db.read('users');
  const uidx=users.findIndex(u=>u.id===userId);
  if(uidx===-1) return res.json({error:'Не авторизован'});
  const user=users[uidx];
  const promos=db.read('promos');
  const pidx=promos.findIndex(p=>p.code===code?.toUpperCase());
  if(pidx===-1) return res.json({error:'Промокод не найден'});
  const p=promos[pidx];
  if(!p.active) return res.json({error:'Промокод неактивен'});
  if(p.uses>=p.maxUses) return res.json({error:'Лимит использований исчерпан'});
  if((user.usedPromos||[]).includes(p.code)) return res.json({error:'Вы уже использовали этот промокод'});
  promos[pidx].uses++;
  db.write('promos',promos);
  users[uidx].balance+=p.bonus;
  users[uidx].usedPromos=[...(user.usedPromos||[]),p.code];
  db.write('users',users);
  res.json({success:true,bonus:p.bonus,newBalance:users[uidx].balance});
});

app.get('/api/promos/public', (_,res) => {
  res.json(db.read('promos').filter(p=>p.active&&p.uses<p.maxUses).map(p=>({code:p.code,bonus:p.bonus,remaining:p.maxUses-p.uses})));
});

// LEADERBOARD
app.get('/api/leaderboard/:type', (req,res) => {
  let users=db.read('users').filter(u=>!u.banned);
  switch(req.params.type) {
    case 'balance':  users.sort((a,b)=>b.balance-a.balance); break;
    case 'wins':     users.sort((a,b)=>(b.wins||0)-(a.wins||0)); break;
    case 'wagered':  users.sort((a,b)=>(b.totalWagered||0)-(a.totalWagered||0)); break;
    case 'winrate':  users=users.filter(u=>(u.wins+u.losses)>=5).sort((a,b)=>b.wins/(b.wins+b.losses+1)-a.wins/(a.wins+a.losses+1)); break;
    case 'level':    users.sort((a,b)=>(b.level||1)-(a.level||1)); break;
    case 'streak':   users.sort((a,b)=>(b.maxWinStreak||0)-(a.maxWinStreak||0)); break;
  }
  res.json(users.slice(0,50).map(safe));
});

// FRIENDS
app.get('/api/friends/:userId', (req,res) => {
  const users=db.read('users');
  const user=users.find(u=>u.id===req.params.userId);
  if(!user) return res.json([]);
  const friends=users.filter(u=>(user.friendIds||[]).includes(u.id));
  const online=getOnline();
  res.json(friends.map(f=>({...safe(f),isOnline:online.includes(f.username)})));
});

app.post('/api/friends/add', (req,res) => {
  const {userId,targetUsername}=req.body||{};
  const users=db.read('users');
  const me=users.findIndex(u=>u.id===userId);
  const they=users.findIndex(u=>u.username.toLowerCase()===targetUsername?.toLowerCase());
  if(me===-1||they===-1) return res.json({error:'Пользователь не найден'});
  if(users[me].friendIds?.includes(users[they].id)) return res.json({error:'Уже в друзьях'});
  users[me].friendIds=[...(users[me].friendIds||[]),users[they].id];
  users[they].friendIds=[...(users[they].friendIds||[]),users[me].id];
  db.write('users',users);
  sendToUser(users[they].id,'friendRequest',{from:users[me].username,fromId:userId,fromAvatar:users[me].avatar});
  res.json({success:true});
});

// TOURNAMENTS
app.get('/api/tournaments', (_,res) => res.json(db.read('tournaments')));

app.post('/api/tournaments/join', (req,res) => {
  const {userId,tournamentId}=req.body||{};
  const ts=db.read('tournaments');
  const idx=ts.findIndex(t=>t.id===tournamentId);
  if(idx===-1) return res.json({error:'Турнир не найден'});
  if(!ts[idx].participants.includes(userId)) ts[idx].participants.push(userId);
  db.write('tournaments',ts);
  res.json({success:true});
});

app.get('/api/tournaments/leaderboard/:id', (req,res) => {
  const t=db.read('tournaments').find(x=>x.id===req.params.id);
  if(!t) return res.json([]);
  const users=db.read('users');
  const bets=db.read('bets');
  let ranked=t.participants.map(pid=>{
    const u=users.find(x=>x.id===pid);
    if(!u) return null;
    const tStart=new Date(t.startDate).getTime();
    const userBets=bets.filter(b=>b.userId===pid&&new Date(b.placedAt).getTime()>=tStart);
    let score=0;
    if(t.type==='balance') score=u.balance;
    if(t.type==='winrate') score=u.wins/(u.wins+u.losses+1)*100;
    if(t.type==='wagered') score=userBets.reduce((s,b)=>s+b.amount,0);
    if(t.type==='express') score=userBets.filter(b=>b.isExpress&&b.items?.length>=5&&b.status==='won').length;
    return {...safe(u),score};
  }).filter(Boolean);
  ranked.sort((a,b)=>b.score-a.score);
  res.json(ranked.slice(0,20));
});

// DUELS
app.post('/api/duels/create', (req,res) => {
  const {userId,targetId,matchId,pick,odds,amount}=req.body||{};
  const users=db.read('users');
  const creator=users.find(u=>u.id===userId);
  if(!creator||creator.balance<+amount) return res.json({error:'Недостаточно средств'});
  const duel={
    id:uuidv4(), creatorId:userId, targetId,
    matchId, pick, odds:+odds, amount:+amount,
    status:'pending', createdAt:now(),
    creatorUsername:creator.username,
  };
  const duels=db.read('duels');
  duels.push(duel);
  db.write('duels',duels);
  sendToUser(targetId,'duelChallenge',{...duel,fromAvatar:creator.avatar||'😊'});
  res.json({success:true,duel});
});

app.post('/api/duels/accept', (req,res) => {
  const {userId,duelId}=req.body||{};
  const duels=db.read('duels');
  const idx=duels.findIndex(d=>d.id===duelId&&d.status==='pending');
  if(idx===-1) return res.json({error:'Дуэль не найдена'});
  const duel=duels[idx];
  const users=db.read('users');
  const acceptor=users.find(u=>u.id===userId);
  if(!acceptor||acceptor.balance<duel.amount) return res.json({error:'Недостаточно средств'});
  duels[idx].status='active';
  duels[idx].targetUsername=acceptor.username;
  db.write('duels',duels);
  sendToUser(duel.creatorId,'duelStarted',{duelId,opponent:acceptor.username});
  res.json({success:true});
});

app.get('/api/duels/:userId', (req,res) => {
  const duels=db.read('duels').filter(d=>d.creatorId===req.params.userId||d.targetId===req.params.userId);
  res.json(duels);
});

// USER PROFILE PUBLIC
app.get('/api/profile/:username', (req,res) => {
  const u=db.read('users').find(x=>x.username.toLowerCase()===req.params.username.toLowerCase());
  if(!u) return res.json({error:'Not found'});
  res.json(safe(u));
});

// ADMIN
app.post('/api/admin/users', requireAdmin, (req,res) => res.json(req.users.map(safe)));

app.post('/api/admin/give-balance', requireAdmin, (req,res) => {
  const {targetUsername,amount}=req.body;
  const idx=req.users.findIndex(u=>u.username.toLowerCase()===targetUsername?.toLowerCase());
  if(idx===-1) return res.json({error:'Не найден'});
  req.users[idx].balance+=parseFloat(amount);
  db.write('users',req.users);
  sendToUser(req.users[idx].id,'balanceUpdate',{newBalance:req.users[idx].balance,reason:`Выдано администратором: +$${amount}`});
  res.json({success:true,newBalance:req.users[idx].balance});
});

app.post('/api/admin/set-balance', requireAdmin, (req,res) => {
  const {targetUserId,amount}=req.body;
  const idx=req.users.findIndex(u=>u.id===targetUserId);
  if(idx===-1) return res.json({error:'Не найден'});
  req.users[idx].balance=parseFloat(amount);
  db.write('users',req.users);
  res.json({success:true});
});

app.post('/api/admin/ban', requireAdmin, (req,res) => {
  const {targetUserId,banned}=req.body;
  const idx=req.users.findIndex(u=>u.id===targetUserId);
  if(idx===-1) return res.json({error:'Не найден'});
  req.users[idx].banned=banned;
  db.write('users',req.users);
  if(banned) {
    // Kick from WS
    for(const [ws,c] of clients) { if(c.userId===targetUserId) { sendTo(ws,'kicked',{reason:'Аккаунт заблокирован'}); ws.close(); } }
  }
  res.json({success:true});
});

app.post('/api/admin/promote', requireAdmin, (req,res) => {
  const {targetUserId}=req.body;
  const idx=req.users.findIndex(u=>u.id===targetUserId);
  if(idx===-1) return res.json({error:'Не найден'});
  req.users[idx].role='admin';
  db.write('users',req.users);
  res.json({success:true});
});

app.post('/api/admin/demote', requireAdmin, (req,res) => {
  const {targetUserId}=req.body;
  const idx=req.users.findIndex(u=>u.id===targetUserId);
  if(idx===-1||req.users[idx].username==='admin') return res.json({error:'Нельзя'});
  req.users[idx].role='user';
  db.write('users',req.users);
  res.json({success:true});
});

app.post('/api/admin/promo/create', requireAdmin, (req,res) => {
  const {code,bonus,maxUses}=req.body;
  const promos=db.read('promos');
  if(promos.find(p=>p.code===code?.toUpperCase())) return res.json({error:'Код существует'});
  const p={id:uuidv4(),code:code.toUpperCase(),bonus:+bonus,maxUses:+maxUses||100,uses:0,active:true,createdAt:now()};
  promos.push(p); db.write('promos',promos);
  res.json({success:true,promo:p});
});

app.post('/api/admin/promo/delete', requireAdmin, (req,res) => {
  db.write('promos', db.read('promos').filter(p=>p.id!==req.body.promoId));
  res.json({success:true});
});

app.post('/api/admin/promo/toggle', requireAdmin, (req,res) => {
  const promos=db.read('promos');
  const idx=promos.findIndex(p=>p.id===req.body.promoId);
  if(idx!==-1) { promos[idx].active=!promos[idx].active; db.write('promos',promos); }
  res.json({success:true});
});

app.post('/api/admin/config', requireAdmin, (req,res) => {
  const {adminId:_,...rest}=req.body;
  saveCfg({...cfg(),...rest});
  broadcast('configUpdate',{config:cfg()});
  res.json({success:true});
});

app.post('/api/admin/gen-matches', requireAdmin, (req,res) => {
  const matches=genMatches();
  db.write('matches',matches);
  broadcast('matchesUpdated',{count:matches.length});
  res.json({success:true,count:matches.length});
});

app.post('/api/admin/resolve-all', requireAdmin, (req,res) => {
  const pending=db.read('bets').filter(b=>b.status==='pending');
  pending.forEach(b=>resolveBet(b.id));
  res.json({success:true,resolved:pending.length});
});

app.post('/api/admin/broadcast', requireAdmin, (req,res) => {
  const {message}=req.body;
  broadcast('adminMessage',{message,from:'Администратор'});
  res.json({success:true});
});

app.post('/api/admin/clear-chat', requireAdmin, (req,res) => {
  chatHistory.length=0;
  broadcast('chatCleared',{});
  res.json({success:true});
});

app.post('/api/admin/create-tournament', requireAdmin, (req,res) => {
  const {name,type,prize,description,days}=req.body;
  const t={
    id:uuidv4(), name, type, prize:+prize,
    description, icon:'🏆',
    startDate:now(),
    endDate:new Date(Date.now()+(+days||7)*86400000).toISOString(),
    participants:[], active:true,
    prizeDistribution:[50,30,20],
  };
  const ts=db.read('tournaments');
  ts.push(t); db.write('tournaments',ts);
  broadcast('newTournament',{tournament:t});
  res.json({success:true,tournament:t});
});

app.get('/api/admin/stats', requireAdmin, (req,res) => {
  const users=req.users;
  const bets=db.read('bets');
  const won=bets.filter(b=>b.status==='won');
  const totalDep=bets.reduce((s,b)=>s+b.amount,0);
  const totalPay=won.reduce((s,b)=>s+b.potential,0);
  res.json({
    totalUsers:users.length,
    onlineNow:clients.size,
    totalBets:bets.length,
    pendingBets:bets.filter(b=>b.status==='pending').length,
    wonBets:won.length,
    lostBets:bets.filter(b=>b.status==='lost').length,
    totalDeposits:totalDep.toFixed(2),
    totalPayouts:totalPay.toFixed(2),
    revenue:(totalDep-totalPay).toFixed(2),
    totalMatches:db.read('matches').length,
    totalChatMessages:chatHistory.length,
    totalTournaments:db.read('tournaments').length,
    bannedUsers:users.filter(u=>u.banned).length,
    adminUsers:users.filter(u=>u.role==='admin').length,
  });
});

// ─── LIVE SIMULATOR ──────────────────────────────────────────────────────────
let simulatorRunning = false;
setInterval(()=>{
  if(simulatorRunning) return; simulatorRunning=true;
  try {
    const matches=db.read('matches');
    let changed=false;
    matches.forEach(m=>{
      if(m.status==='live'||m.isLive) {
        if(Math.random()<0.18) {
          const parts=(m.score||'0-0').split('-').map(Number);
          Math.random()<0.45 ? parts[0]++ : parts[1]++;
          m.score=parts.join('-'); changed=true;
        }
        if(m.minute!==null&&m.minute<90) { m.minute=Math.min(90,(m.minute||0)+1); changed=true; }
        if(Math.random()<0.08) {
          Object.keys(m.odds).forEach(k=>{ if(m.odds[k]!==null) m.odds[k]=Math.max(1.05,parseFloat((m.odds[k]+(Math.random()-.5)*.12).toFixed(2))); });
          changed=true;
        }
        m.viewers=Math.max(100,m.viewers+Math.floor((Math.random()-.3)*60));
      }
    });
    if(changed) {
      db.write('matches',matches);
      broadcast('liveUpdate',{matches:matches.filter(m=>m.isLive||m.status==='live').map(m=>({id:m.id,score:m.score,minute:m.minute,odds:m.odds,viewers:m.viewers}))});
    }
  } finally { simulatorRunning=false; }
}, 4000);

// Promote upcoming → live
setInterval(()=>{
  const matches=db.read('matches');
  const liveCount=matches.filter(m=>m.status==='live').length;
  if(liveCount<6) {
    const upcoming=matches.filter(m=>m.status==='upcoming');
    if(upcoming.length>0) {
      const m=upcoming[Math.floor(Math.random()*upcoming.length)];
      m.status='live'; m.isLive=true; m.score='0-0'; m.minute=1;
      db.write('matches',matches);
      broadcast('matchLive',{match:m});
    }
  }
}, 45000);

// Auto-expire old bets (fallback)
setInterval(()=>{
  const bets=db.read('bets').filter(b=>b.status==='pending');
  const old=bets.filter(b=>Date.now()-new Date(b.placedAt).getTime()>90000);
  old.forEach(b=>resolveBet(b.id));
}, 20000);

// ─── START ────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
initDB();
server.listen(PORT,'0.0.0.0',()=>{
  const line = '═'.repeat(52);
  console.log(`╔${line}╗`);
  console.log(`║         ♛  BetKing v3.0 запущен! ♛              ║`);
  console.log(`╠${line}╣`);
  console.log(`║  URL:     http://localhost:${PORT}                    ║`);
  console.log(`║  Admin:   admin / admin123                         ║`);
  console.log(`╚${line}╝`);
});
