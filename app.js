'use strict';
/* =========================================================
   Dart Online – licznik X01 z grą online (PeerJS / WebRTC)
   Host (twórca pokoju) trzyma stan meczu i rozsyła go do gościa.
   ========================================================= */

const PEER_PREFIX = 'dartonline-pl-v1-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
const QUICK = [26, 41, 45, 60, 81, 85, 100, 140, 180];

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- CHECKOUTY ---------------- */
// Standardowa tabela zamknięć (double out). Brak wpisu = nie da się zamknąć (159, 162, 163, 165, 166, 168, 169).
const CO_STANDARD = `
170 T20 T20 Bull|167 T20 T19 Bull|164 T20 T18 Bull|161 T20 T17 Bull|160 T20 T20 D20|158 T20 T20 D19|157 T20 T19 D20|
156 T20 T20 D18|155 T20 T19 D19|154 T20 T18 D20|153 T20 T19 D18|152 T20 T20 D16|151 T20 T17 D20|150 T20 T18 D18|
149 T20 T19 D16|148 T20 T20 D14|147 T20 T17 D18|146 T20 T18 D16|145 T20 T15 D20|144 T20 T20 D12|143 T20 T17 D16|
142 T20 T14 D20|141 T20 T19 D12|140 T20 T20 D10|139 T20 T13 D20|138 T20 T18 D12|137 T20 T19 D10|136 T20 T20 D8|
135 T20 T17 D12|134 T20 T14 D16|133 T20 T19 D8|132 T20 T16 D12|131 T20 T13 D16|130 T20 T20 D5|129 T19 T16 D12|
128 T18 T14 D16|127 T20 T17 D8|126 T19 T19 D6|125 25 T20 D20|124 T20 T16 D8|123 T19 T16 D9|122 T18 T20 D4|
121 T20 T11 D14|120 T20 20 D20|119 T19 T12 D13|118 T20 18 D20|117 T20 17 D20|116 T20 16 D20|115 T20 15 D20|
114 T20 14 D20|113 T20 13 D20|112 T20 12 D20|111 T20 19 D16|110 T20 Bull|109 T20 17 D16|108 T20 16 D16|
107 T19 Bull|106 T20 14 D16|105 T20 13 D16|104 T18 Bull|103 T19 6 D20|102 T20 10 D16|101 T17 Bull|100 T20 D20|
99 T19 10 D16|98 T20 D19|97 T19 D20|96 T20 D18|95 T19 D19|94 T18 D20|93 T19 D18|92 T20 D16|91 T17 D20|90 T20 D15|
89 T19 D16|88 T16 D20|87 T17 D18|86 T18 D16|85 T15 D20|84 T20 D12|83 T17 D16|82 Bull D16|81 T19 D12|80 T20 D10|
79 T19 D11|78 T18 D12|77 T19 D10|76 T20 D8|75 T17 D12|74 T14 D16|73 T19 D8|72 T16 D12|71 T13 D16|70 T18 D8|
69 T19 D6|68 T20 D4|67 T17 D8|66 T10 D18|65 T19 D4|64 T16 D8|63 T13 D12|62 T10 D16|61 T15 D8|60 20 D20|
59 19 D20|58 18 D20|57 17 D20|56 16 D20|55 15 D20|54 14 D20|53 13 D20|52 12 D20|51 11 D20|50 10 D20|
49 9 D20|48 16 D16|47 7 D20|46 6 D20|45 13 D16|44 4 D20|43 3 D20|42 10 D16|41 9 D16|40 D20|
39 7 D16|38 D19|37 5 D16|36 D18|35 3 D16|34 D17|33 1 D16|32 D16|31 15 D8|30 D15|29 13 D8|28 D14|27 11 D8|26 D13|
25 9 D8|24 D12|23 7 D8|22 D11|21 5 D8|20 D10|19 3 D8|18 D9|17 1 D8|16 D8|15 7 D4|14 D7|13 5 D4|12 D6|11 3 D4|
10 D5|9 1 D4|8 D4|7 3 D2|6 D3|5 1 D2|4 D2|3 1 D1|2 D1`;
const CO_TABLE = new Map(CO_STANDARD.split('|').map((e) => e.trim()).filter(Boolean)
  .map((e) => { const [n, ...d] = e.split(/\s+/); return [+n, d]; }));

// wszystkie pola tarczy
const dartValue = (l) => (l === 'Bull' ? 50 : l === '25' ? 25 : l[0] === 'T' ? 3 * l.slice(1) : l[0] === 'D' ? 2 * l.slice(1) : +l);
const ALL_DARTS = [];
for (let n = 20; n >= 1; n--) ALL_DARTS.push('T' + n);
for (let n = 20; n >= 1; n--) ALL_DARTS.push(String(n));
ALL_DARTS.push('25', 'Bull');
for (let n = 20; n >= 1; n--) ALL_DARTS.push('D' + n);
const isDoubleDart = (l) => l === 'Bull' || l[0] === 'D';

// najmniejsza liczba lotek potrzebna do zamknięcia (do pytania "którą lotką")
const mdCache = new Map();
function minDarts(rem, dO) {
  const key = rem + (dO ? 'd' : 's');
  if (mdCache.has(key)) return mdCache.get(key);
  const vals = [...new Set(ALL_DARTS.map(dartValue))];
  const fin = [...new Set(ALL_DARTS.filter((l) => !dO || isDoubleDart(l)).map(dartValue))];
  let res = null;
  if (rem > 0 && rem <= 180) {
    if (fin.includes(rem)) res = 1;
    else if (fin.some((f) => vals.includes(rem - f))) res = 2;
    else if (fin.some((f) => vals.some((a) => vals.includes(rem - f - a)))) res = 3;
  }
  mdCache.set(key, res);
  return res;
}

// single out: zwykłe single mają pierwszeństwo przed 25/Bull
const SETUP_SINGLE = [];
for (let n = 20; n >= 15; n--) SETUP_SINGLE.push('T' + n);
for (let n = 20; n >= 1; n--) SETUP_SINGLE.push(String(n));
SETUP_SINGLE.push('25', 'Bull');
for (let n = 14; n >= 1; n--) SETUP_SINGLE.push('T' + n);
for (let n = 20; n >= 1; n--) SETUP_SINGLE.push('D' + n);

const coCache = new Map();
function checkout(rem, doubleOut) {
  if (doubleOut) return CO_TABLE.get(rem) || null;
  if (coCache.has(rem)) return coCache.get(rem);
  const md = minDarts(rem, false);
  let best = null, bestR = Infinity;
  const S = SETUP_SINGLE, v = S.map(dartValue);
  if (md === 1) best = [S[v.indexOf(rem)]];
  else if (md === 2) { for (let i = 0; i < S.length; i++) for (let j = 0; j < S.length; j++) if (v[i] + v[j] === rem && i + j < bestR) { best = [S[i], S[j]]; bestR = i + j; } }
  else if (md === 3) { for (let i = 0; i < S.length; i++) for (let j = i; j < S.length; j++) for (let k = 0; k < S.length; k++) if (v[i] + v[j] + v[k] === rem && i + j + k < bestR) { best = [S[i], S[j], S[k]]; bestR = i + j + k; } }
  coCache.set(rem, best);
  return best;
}

/* ---------------- LOGIKA MECZU ---------------- */
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

function newMatch(settings, names, starter) {
  return {
    id: uid(), settings, seq: 1, leg: 1, winner: null, lastEvent: null, undo: [],
    current: starter, legStarter: starter, matchStarter: starter,
    players: names.map((name) => ({
      name, score: settings.start, legs: 0, legDarts: 0, legTurns: 0, last: null,
      st: { pts: 0, darts: 0, f9pts: 0, f9darts: 0, hi: 0, t100: 0, t140: 0, t180: 0, bestCo: 0, cos: 0 },
    })),
  };
}

function snapshot(s) { const c = { ...s, undo: [] }; return JSON.stringify(c); }

function applyTurn(s, p, points, coDarts) {
  if (s.winner != null) return 'Mecz jest zakończony';
  if (p !== s.current) return 'To nie twoja kolejka';
  if (!Number.isInteger(points) || points < 0 || points > 180 || IMPOSSIBLE.has(points)) return `${points} – nie da się rzucić takiego wyniku`;
  const pl = s.players[p];
  const dO = s.settings.doubleOut;
  const rem = pl.score - points;
  if (rem === 0 && !checkout(pl.score, dO)) return `${points} nie da się zakończyć${dO ? ' na podwójnym' : ''}`;

  s.undo.push({ by: p, snap: snapshot(s) });
  if (s.undo.length > 40) s.undo.shift();

  const bust = rem < 0 || (dO && rem === 1);
  const finished = rem === 0;
  let darts = 3;
  if (finished) { const md = minDarts(pl.score, dO); darts = Math.min(3, Math.max(md, coDarts || md)); }
  const scored = bust ? 0 : points;

  pl.legTurns++; pl.legDarts += darts;
  const st = pl.st;
  st.pts += scored; st.darts += darts;
  if (pl.legTurns <= 3) { st.f9pts += scored; st.f9darts += darts; }
  if (!bust) {
    st.hi = Math.max(st.hi, points);
    if (points === 180) st.t180++; else if (points >= 140) st.t140++; else if (points >= 100) st.t100++;
  }
  pl.last = bust ? 'BUST' : points;
  s.seq++;
  s.lastEvent = { seq: s.seq, type: bust ? 'bust' : 'turn', p, points };

  if (finished) {
    pl.legs++; st.cos++; st.bestCo = Math.max(st.bestCo, pl.score);
    const ev = { seq: s.seq, p, points, legDarts: pl.legDarts, co: pl.score };
    if (pl.legs >= s.settings.legs) {
      pl.score = 0; s.winner = p; s.lastEvent = { ...ev, type: 'match' };
    } else {
      s.leg++;
      s.legStarter = (s.legStarter + 1) % s.players.length;
      s.current = s.legStarter;
      for (const q of s.players) { q.score = s.settings.start; q.legDarts = 0; q.legTurns = 0; q.last = null; }
      s.lastEvent = { ...ev, type: 'leg' };
    }
  } else {
    pl.score -= scored;
    s.current = (p + 1) % s.players.length;
  }
  return null;
}

function applyUndo(s, requester) {
  const top = s.undo[s.undo.length - 1];
  if (!top) return { err: 'Nie ma czego cofnąć' };
  if (requester != null && top.by !== requester) return { err: 'Możesz cofnąć tylko swój ostatni rzut' };
  const prev = JSON.parse(top.snap);
  prev.undo = s.undo.slice(0, -1);
  prev.seq = s.seq + 1;
  prev.lastEvent = { seq: prev.seq, type: 'undo', p: top.by };
  return { s: prev };
}

const avg = (pts, darts) => (darts ? (pts / darts * 3).toFixed(1) : '0.0');

/* ---------------- STAN APLIKACJI ---------------- */
const app = {
  mode: null,     // 'local' | 'solo' | 'host' | 'guest'
  avatars: [],    // zdjęcia graczy (poza stanem meczu, żeby nie przesyłać ich co rzut)
  pids: [],       // id profili graczy (online) – do bilansu z przeciwnikiem
  endedId: null,  // id meczu, którego ekran końca był pokazany (do cofania po końcu)
  me: null,       // indeks gracza na tym urządzeniu (null = lokalnie oba)
  S: null,        // stan meczu
  peer: null, conn: null, code: null,
  entry: '', shownSeq: 0, leaving: false, retryTimer: null,
  setup: { start: 501, legs: 3, out: 'double', starter: '0' },
  setupMode: 'create',
};

/* ---------------- PROFIL (lokalny, bez hasła) ---------------- */
const PROFILE_KEY = 'dart.profile', HIST_KEY = 'dart.history', DELETED_KEY = 'dart.deleted';
const profile = {
  get() { try { return JSON.parse(localStorage.getItem(PROFILE_KEY)); } catch (e) { return null; } },
  save(p) { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); },
  history() { try { return JSON.parse(localStorage.getItem(HIST_KEY)) || []; } catch (e) { return []; } },
  saveHistory(h) { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, 1000))); },
  // gry usunięte ręcznie – nie mogą zapisać się ponownie (np. po odświeżeniu albo ponownym połączeniu)
  deleted() { try { return JSON.parse(localStorage.getItem(DELETED_KEY)) || []; } catch (e) { return []; } },
  saveDeleted(d) { localStorage.setItem(DELETED_KEY, JSON.stringify(d.slice(-3000))); },
};
const me = () => profile.get() || { name: 'Gracz', photo: null };
const myName = () => me().name || 'Gracz';
const myPhoto = () => me().photo || null;

const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const validPhoto = (p) => (typeof p === 'string' && p.length < 200000 && PHOTO_RE.test(p) ? p : null);
const AV_COLORS = ['#2fbf71', '#e5484d', '#f5c542', '#4c8dff', '#b36bff', '#ff8a3d'];
function avatarHTML(photo, name) {
  if (validPhoto(photo)) return `<img class="avatar" src="${photo}" alt="">`;
  const n = String(name || '?').trim() || '?';
  const c = AV_COLORS[[...n].reduce((a, ch) => a + ch.charCodeAt(0), 0) % AV_COLORS.length];
  return `<span class="avatar" style="background:${c};color:#0b0f0d">${esc([...n][0].toUpperCase())}</span>`;
}

function resizePhoto(file, size = 192) {
  return new Promise((res, rej) => {
    const img = new Image(), url = URL.createObjectURL(file);
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = size;
      const m = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - m) / 2, (img.height - m) / 2, m, m, 0, 0, size, size);
      URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = rej; img.src = url;
  });
}
let photoCb = null;
function pickPhoto(cb) { photoCb = cb; $('photoInput').value = ''; $('photoInput').click(); }

function recordMatch() {
  const S = app.S;
  if (!S || S.winner == null || !S.id) return;
  if (profile.deleted().includes(S.id)) return;
  const h = profile.history();
  if (h.some((m) => m.id === S.id)) return;
  const idx = app.me == null ? 0 : app.me;
  const pl = S.players[idx];
  const oi = S.players.length > 1 ? 1 - idx : -1;
  const o = oi >= 0 ? S.players[oi] : null;
  const online = app.mode === 'host' || app.mode === 'guest';
  h.unshift({
    id: S.id, date: Date.now(),
    mode: online ? 'online' : app.mode,
    opp: o ? o.name : '', oppId: online && o ? app.pids[oi] || null : null,
    oppPts: o ? o.st.pts : 0, oppDarts: o ? o.st.darts : 0,
    won: S.winner === idx,
    legsFor: pl.legs, legsAgainst: o ? o.legs : 0,
    start: S.settings.start, legsTarget: S.settings.legs, ...pl.st,
  });
  profile.saveHistory(h);
  renderChip();
}
// mecz cofnięty z ekranu końca → znika ze statystyk (zapisze się znowu po ponownym zakończeniu)
function unrecordMatch(id) {
  const h = profile.history();
  const n = h.filter((m) => m.id !== id);
  if (n.length !== h.length) { profile.saveHistory(n); renderChip(); }
}

function aggregate(list) {
  const a = { n: list.length, w: 0, versus: 0, pts: 0, darts: 0, f9p: 0, f9d: 0, hi: 0, t100: 0, t140: 0, t180: 0, bestCo: 0, cos: 0, legs: 0, bestAvg: 0 };
  for (const m of list) {
    if (m.mode !== 'solo') { a.versus++; if (m.won) a.w++; }
    a.pts += m.pts; a.darts += m.darts; a.f9p += m.f9pts; a.f9d += m.f9darts;
    a.hi = Math.max(a.hi, m.hi); a.t100 += m.t100; a.t140 += m.t140; a.t180 += m.t180;
    a.bestCo = Math.max(a.bestCo, m.bestCo); a.cos += m.cos; a.legs += m.legsFor;
    if (m.darts) a.bestAvg = Math.max(a.bestAvg, m.pts / m.darts * 3);
  }
  return a;
}

const plMecz = (n) => (n === 1 ? 'mecz' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'mecze' : 'meczów');
function renderChip() {
  const p = me(), a = aggregate(profile.history());
  $('profileChip').innerHTML = `${avatarHTML(p.photo, p.name)}
    <div><div class="pc-name">${esc(p.name)}</div><div class="pc-sub">${a.n ? `${a.n} ${plMecz(a.n)} · śr. ${avg(a.pts, a.darts)}` : 'Twój profil i statystyki'}</div></div>
    <span class="pc-go">›</span>`;
}

function headToHead(list) {
  const groups = new Map();
  for (const m of list) {                       // lista: od najnowszych
    if (m.mode === 'solo' || !m.opp) continue;
    const key = m.oppId ? 'id:' + m.oppId : 'name:' + String(m.opp).trim().toLowerCase();
    let g = groups.get(key);
    if (!g) { g = { key, name: m.opp, byId: !!m.oppId, modes: new Set(), games: [] }; groups.set(key, g); }
    g.modes.add(m.mode); g.games.push(m);
  }
  return [...groups.values()].map((g) => {
    const a = { n: g.games.length, w: 0, lf: 0, la: 0, myPts: 0, myDarts: 0, opPts: 0, opDarts: 0 };
    for (const m of g.games) {
      if (m.won) a.w++;
      a.lf += m.legsFor || 0; a.la += m.legsAgainst || 0;
      a.myPts += m.pts || 0; a.myDarts += m.darts || 0;
      if (m.oppDarts) { a.opPts += m.oppPts; a.opDarts += m.oppDarts; }
    }
    // obecna seria (od najnowszego meczu) i najdłuższa seria zwycięstw
    let cur = 0; const firstWon = g.games[0].won;
    for (const m of g.games) { if (m.won === firstWon) cur++; else break; }
    let best = 0, run = 0;
    for (const m of [...g.games].reverse()) { run = m.won ? run + 1 : 0; best = Math.max(best, run); }
    return { ...g, ...a, streak: firstWon ? cur : -cur, bestStreak: best };
  }).sort((x, y) => y.n - x.n || y.games[0].date - x.games[0].date);
}

function renderH2H(list) {
  const box = $('h2hList');
  const groups = statMode === 'solo' ? [] : headToHead(list);
  $('h2hLabel').classList.toggle('hidden', !groups.length);
  box.innerHTML = groups.map((g) => {
    const modes = [...g.modes].map((m) => (MODE_LABEL[m] || '').split(' ')[0]).join(' ');
    const streak = g.streak > 0 ? `<span class="good">${g.streak}× W z rzędu</span>` : `<span class="bad">${-g.streak}× P z rzędu</span>`;
    return `<div class="h2h">
      <div class="h2h-top">${avatarHTML(null, g.name)}
        <div class="hmid"><div>${esc(g.name)} <span class="small">${modes}</span></div>
          <div>Mecze ${g.n} · <b class="good">${g.w}</b>–<b class="bad">${g.n - g.w}</b> · Legi ${g.lf}:${g.la}</div></div>
        <div class="havg">${avg(g.myPts, g.myDarts)} <span class="muted">vs</span> ${g.opDarts ? avg(g.opPts, g.opDarts) : '–'}<small>średnie (ty vs on)</small></div>
      </div>
      <div class="h2h-foot">Seria: ${streak} · Najdłuższa seria zwycięstw: <b>${g.bestStreak}</b></div>
    </div>`;
  }).join('');
}

let statMode = 'all', histShow = 40;
const MODE_LABEL = { online: '🌐 Online', local: '📱 Lokalnie', solo: '🎯 Solo' };
function renderStats() {
  const all = profile.history();
  const list = statMode === 'all' ? all : all.filter((m) => m.mode === statMode);
  const a = aggregate(list);
  const tile = (v, l, hl) => `<div class="stat ${hl ? 'hl' : ''}"><b>${v}</b><span>${l}</span></div>`;
  $('statGrid').innerHTML = [
    tile(avg(a.pts, a.darts), 'Średnia (3 lotki)', true),
    tile(avg(a.f9p, a.f9d), 'Śr. 1. 9 lotek'),
    tile(a.bestAvg.toFixed(1), 'Najlepsza średnia'),
    tile(a.n, 'Mecze'),
    tile(a.versus ? `${a.w}/${a.versus}` : '–', 'Wygrane'),
    tile(a.versus ? Math.round(a.w / a.versus * 100) + '%' : '–', '% wygranych'),
    tile(a.t180, '180'),
    tile(a.t140, '140+'),
    tile(a.t100, '100+'),
    tile(a.bestCo || '–', 'Najwyższy checkout'),
    tile(a.legs, 'Wygrane legi'),
    tile(a.darts, 'Rzucone lotki'),
  ].join('');
  renderH2H(list);
  $('btnMore').classList.toggle('hidden', list.length <= histShow);
  $('btnMore').textContent = `Pokaż więcej (${list.length - histShow})`;
  $('historyList').innerHTML = list.length ? list.slice(0, histShow).map((m) => {
    const res = m.mode === 'solo' ? ['s', '✓'] : m.won ? ['w', 'W'] : ['l', 'P'];
    const d = new Date(m.date).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
    const title = m.mode === 'solo' ? `Trening ${m.start}` : `vs ${esc(m.opp)} · ${m.legsFor}:${m.legsAgainst}`;
    return `<div class="hrow"><span class="res ${res[0]}">${res[1]}</span>
      <div class="hmid"><div>${title}</div><div>${MODE_LABEL[m.mode] || ''} · ${m.start} · ${d}</div></div>
      <div class="havg">${avg(m.pts, m.darts)}<small>średnia</small></div>
      <button class="hdel" data-del="${esc(m.id)}" aria-label="Usuń grę" title="Usuń grę">🗑</button></div>`;
  }).join('') : '<p class="muted center small">Brak rozegranych meczów – czas rzucać! 🎯</p>';
}

function confirmDelete(id) {
  const m = profile.history().find((x) => x.id === id);
  if (!m) return;
  const when = new Date(m.date).toLocaleString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const who = m.mode === 'solo' ? `Trening solo · ${m.start}` : `vs ${esc(m.opp)} · ${MODE_LABEL[m.mode] || ''}`;
  const res = m.mode === 'solo' ? `${m.legsFor} ${m.legsFor === 1 ? 'leg' : 'legi'}` : `${m.won ? 'Wygrana' : 'Przegrana'} ${m.legsFor}:${m.legsAgainst}`;
  modal(`<h3>Usunąć tę grę?</h3>
    <div class="delinfo"><b>${who}</b><br>${res} · średnia ${avg(m.pts, m.darts)}<br><span class="muted">${when}</span></div>
    <p class="small">Gra zniknie ze wszystkich statystyk: średnich, rekordów, 180, checkoutów, % wygranych i bilansu z przeciwnikiem.</p>
    ${m.mode === 'online' ? '<p class="small warn">Usuwasz ją tylko na tym urządzeniu – u przeciwnika ta gra zostanie.</p>' : ''}
    <div class="mrow"><button class="btn" id="mNo">Anuluj</button><button class="btn danger" id="mYes">Usuń</button></div>`);
  $('mNo').onclick = closeModal;
  $('mYes').onclick = () => { closeModal(); deleteGame(id); };
}

function deleteGame(id) {
  const h = profile.history();
  const idx = h.findIndex((m) => m.id === id);
  if (idx < 0) return;
  const [removed] = h.splice(idx, 1);
  profile.saveHistory(h);
  const del = profile.deleted(); if (!del.includes(id)) { del.push(id); profile.saveDeleted(del); }
  renderStats(); renderChip();
  snack('Usunięto grę', 'Cofnij', () => {
    const h2 = profile.history();
    if (!h2.some((m) => m.id === id)) { h2.splice(Math.min(idx, h2.length), 0, removed); profile.saveHistory(h2); }
    profile.saveDeleted(profile.deleted().filter((x) => x !== id));
    renderStats(); renderChip();
  }, 5000);
}

let snackT;
function snack(text, action, cb, ms) {
  const el = $('snack');
  el.innerHTML = `<span>${esc(text)}</span><button id="snackBtn">${esc(action)}</button>`;
  el.classList.add('show');
  clearTimeout(snackT);
  const hide = () => { el.classList.remove('show'); clearTimeout(snackT); };
  $('snackBtn').onclick = () => { hide(); cb(); };
  snackT = setTimeout(hide, ms);
}

function openProfile() {
  const p = me();
  $('profAvatar').innerHTML = avatarHTML(p.photo, p.name);
  $('profName').value = p.name;
  $('profSince').textContent = 'Profil od ' + new Date(p.created || Date.now()).toLocaleDateString('pl-PL');
  histShow = 40;
  renderStats();
  show('profile');
}

function initProfile() {
  // ekran powitalny
  let welcomePhoto = null;
  const drawW = () => ($('welcomeAvatar').innerHTML = avatarHTML(welcomePhoto, $('welcomeName').value || '?'));
  $('welcomeName').value = localStorage.getItem('dart.name') || '';
  drawW();
  $('welcomeName').addEventListener('input', drawW);
  $('welcomeAvatar').addEventListener('click', () => pickPhoto((ph) => { welcomePhoto = ph; drawW(); }));
  $('btnWelcomeGo').addEventListener('click', () => {
    const n = $('welcomeName').value.trim().slice(0, 16);
    if (!n) { $('welcomeName').focus(); toast('Wpisz swoje imię', 'red'); return; }
    profile.save({ id: uid(), name: n, photo: welcomePhoto, created: Date.now() });
    renderChip();
    if (app.pendingJoin) { const j = app.pendingJoin; app.pendingJoin = null; show('join'); join(j); }
    else show('home');
  });

  $('photoInput').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f || !photoCb) return;
    try { photoCb(await resizePhoto(f)); } catch (err) { toast('Nie udało się wczytać zdjęcia', 'red'); }
  });

  // ekran profilu
  $('profileChip').addEventListener('click', openProfile);
  document.querySelectorAll('[data-home]').forEach((b) => b.addEventListener('click', () => { renderChip(); show('home'); }));
  $('profAvatar').addEventListener('click', () => pickPhoto((ph) => {
    const p = me(); p.photo = ph; profile.save(p); $('profAvatar').innerHTML = avatarHTML(ph, p.name);
  }));
  $('profName').addEventListener('change', () => {
    const n = $('profName').value.trim().slice(0, 16);
    const p = me();
    if (!n) { $('profName').value = p.name; return; }
    p.name = n; profile.save(p); $('profAvatar').innerHTML = avatarHTML(p.photo, n); toast('Zapisano', '', 900);
  });
  $('historyList').addEventListener('click', (e) => { const b = e.target.closest('[data-del]'); if (b) confirmDelete(b.dataset.del); });
  $('btnMore').addEventListener('click', () => { histShow += 40; renderStats(); });
  $('segStatMode').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    $('segStatMode').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    statMode = b.dataset.v; histShow = 40; renderStats();
  }));

  // kopia zapasowa
  $('btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ v: 2, profile: me(), history: profile.history(), deleted: profile.deleted() })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `dart-online-${myName()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $('btnImport').addEventListener('click', () => { $('importInput').value = ''; $('importInput').click(); });
  $('importInput').addEventListener('change', async (e) => {
    const f = e.target.files[0]; if (!f) return;
    let d;
    try { d = JSON.parse(await f.text()); if (!d.profile || !d.profile.name || !Array.isArray(d.history)) throw 0; }
    catch (err) { toast('To nie jest plik kopii Dart Online', 'red', 2000); return; }
    modal(`<h3>Wczytać kopię?</h3><p>Profil „${esc(d.profile.name)}” i ${d.history.length} meczów zastąpią obecne dane na tym urządzeniu.</p>
      <div class="mrow"><button class="btn" id="mNo">Anuluj</button><button class="btn primary" id="mYes">Wczytaj</button></div>`);
    $('mNo').onclick = closeModal;
    $('mYes').onclick = () => {
      d.profile.photo = validPhoto(d.profile.photo);
      if (!d.profile.id) d.profile.id = uid();
      profile.save(d.profile); profile.saveHistory(d.history);
      if (Array.isArray(d.deleted)) profile.saveDeleted(d.deleted.filter((x) => typeof x === 'string'));
      closeModal(); openProfile(); renderChip(); toast('Wczytano', '', 1200);
    };
  });
}

/* ---------------- ZAPIS TRWAJĄCEGO MECZU ---------------- */
const LIVE_KEY = 'dart.live';
function getLive() { try { const d = JSON.parse(localStorage.getItem(LIVE_KEY)); return d && d.mode ? d : null; } catch (e) { return null; } }
function clearLive() { localStorage.removeItem(LIVE_KEY); renderResume(); }
function saveLive() {
  const S = app.S;
  if (!S || !app.mode) return;
  if (S.winner != null) { clearLive(); return; }
  const d = {
    v: 1, mode: app.mode, me: app.me, code: app.code, avatars: app.avatars, pids: app.pids, savedAt: Date.now(),
    info: { names: S.players.map((p) => p.name), start: S.settings.start, scores: S.players.map((p) => p.score), legs: S.players.map((p) => p.legs) },
  };
  if (app.mode !== 'guest') d.S = S;           // gość dostaje stan od hosta
  try { localStorage.setItem(LIVE_KEY, JSON.stringify(d)); }
  catch (e) { try { d.avatars = []; localStorage.setItem(LIVE_KEY, JSON.stringify(d)); } catch (e2) {} }
}
function renderResume() {
  const d = getLive(), box = $('resumeBox');
  if (!box) return;
  box.classList.toggle('hidden', !d);
  if (!d) return;
  const i = d.info || {};
  const label = { solo: '🎯 Trening solo', local: '📱 Gra lokalna', host: '🌐 Online · pokój ' + (d.code || ''), guest: '🌐 Online · pokój ' + (d.code || '') }[d.mode] || '';
  const score = (i.names || []).map((n, k) => `${esc(n)} ${i.scores ? i.scores[k] : ''}`).join(' · ');
  $('resumeInfo').innerHTML = `${label}<br><span class="muted small">${score}</span>`;
}
function resumeLive() {
  const d = getLive();
  if (!d) return;
  if (d.mode === 'guest') { show('join'); $('joinCode').value = d.code || ''; join(d.code); return; }
  if (!d.S) { clearLive(); return; }
  if (d.mode === 'host' && !needPeer()) return;
  teardown();
  app.leaving = false;
  app.mode = d.mode; app.me = d.me; app.code = d.code || null;
  app.avatars = Array.isArray(d.avatars) ? d.avatars.map(validPhoto) : [];
  app.pids = Array.isArray(d.pids) ? d.pids : [];
  startMatch(d.S);
  if (d.mode === 'host') { setNet('łączę…', 'bad'); createHostPeer(d.code, true); }
}

/* ---------------- WIDOKI ---------------- */
function show(view) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('hidden', v.id !== 'v-' + view));
  if (view === 'home') renderResume();
  if (view === 'game') keepAwake(true); else keepAwake(false);
}

let toastT;
function toast(text, cls = '', ms = 1500) {
  const t = $('toast');
  const inGame = !$('v-game').classList.contains('hidden') && $('modal').classList.contains('hidden');
  if (inGame) { const r = $('pad').getBoundingClientRect(); t.style.top = Math.round(r.top + Math.min(r.height * 0.3, 90)) + 'px'; }
  else t.style.top = '';
  t.textContent = text; t.className = 'toast show ' + cls;
  clearTimeout(toastT); toastT = setTimeout(() => (t.className = 'toast ' + cls), ms);
}
/* ---------------- GŁOS SĘDZIEGO ---------------- */
const caller = {
  on: localStorage.getItem('dart.voice') !== '0',
  unlocked: false, voice: null,
  ok() { return 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'; },
  pickVoice() {
    if (!this.ok()) return;
    const vs = speechSynthesis.getVoices();
    this.voice = vs.find((v) => /^en[-_]GB/i.test(v.lang)) || vs.find((v) => /^en/i.test(v.lang)) || null;
  },
  utter(text, volume = 1) {
    const u = new SpeechSynthesisUtterance(text);
    if (!this.voice) this.pickVoice();
    if (this.voice) u.voice = this.voice;
    u.lang = this.voice ? this.voice.lang : 'en-GB'; u.rate = 0.95; u.volume = volume;
    return u;
  },
  say(parts) {
    if (!this.on || !this.ok() || !parts.length) return;
    try { speechSynthesis.cancel(); parts.forEach((t) => speechSynthesis.speak(this.utter(t))); } catch (e) {}
  },
  // iPhone: mowa działa dopiero po pierwszym dotknięciu – odblokuj cichym zdaniem
  unlock() {
    if (this.unlocked || !this.ok()) return;
    this.unlocked = true;
    try { speechSynthesis.speak(this.utter(' ', 0)); } catch (e) {}
  },
  set(on) {
    this.on = on; localStorage.setItem('dart.voice', on ? '1' : '0');
    if (!on && this.ok()) speechSynthesis.cancel();
    renderVoiceBtn();
    if (on) this.say(['Game on']);
  },
};
function renderVoiceBtn() {
  const b = $('btnVoice'); if (!b) return;
  b.textContent = caller.on ? '🔊' : '🔇';
  b.title = caller.on ? 'Głos sędziego: włączony' : 'Głos sędziego: wyłączony';
  b.classList.toggle('off', !caller.on);
  if (!caller.ok()) b.classList.add('hidden');
}
if (caller.ok()) { caller.pickVoice(); speechSynthesis.addEventListener && speechSynthesis.addEventListener('voiceschanged', () => caller.pickVoice()); }
['touchend', 'click', 'keydown'].forEach((ev) => document.addEventListener(ev, () => caller.unlock(), { once: true, capture: true }));
const callScore = (n) => (n === 180 ? 'One hundred and eighty!' : n === 0 ? 'No score' : String(n));

function buzz(p) { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} }

function modal(html) { $('mbox').innerHTML = html; $('modal').classList.remove('hidden'); }
function closeModal() { $('modal').classList.add('hidden'); $('mbox').innerHTML = ''; delete $('mbox').dataset.end; }

let wakeLock = null;
async function keepAwake(on) {
  try {
    if (on && !wakeLock && 'wakeLock' in navigator) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => (wakeLock = null)); }
    if (!on && wakeLock) { await wakeLock.release(); wakeLock = null; }
  } catch (e) {}
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && app.S) keepAwake(true); });

/* ---------------- MENU / USTAWIENIA ---------------- */
function initMenu() {
  document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => {
    const go = b.dataset.go;
    if (go === 'join') { show('join'); setTimeout(() => $('joinCode').focus(), 50); return; }
    app.setupMode = go;
    $('setupTitle').textContent = { local: 'Gra lokalna', solo: 'Trening solo', create: 'Mecz online' }[go];
    $('btnSetupGo').textContent = go === 'create' ? 'Utwórz pokój' : 'Zaczynamy!';
    $('name2Field').classList.toggle('hidden', go !== 'local');
    $('starterGroup').classList.toggle('hidden', go === 'solo');
    show('setup');
  }));
  document.querySelectorAll('[data-back]').forEach((b) => b.addEventListener('click', () => { teardown(); show('home'); }));

  const seg = (id, key) => $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    app.setup[key] = b.dataset.v;
  }));
  seg('segStart', 'start'); seg('segLegs', 'legs'); seg('segOut', 'out'); seg('segStarter', 'starter');

  $('btnSetupGo').addEventListener('click', () => {
    const settings = { start: +app.setup.start, legs: +app.setup.legs, doubleOut: app.setup.out === 'double' };
    let starter = app.setup.starter === 'r' ? (Math.random() < 0.5 ? 0 : 1) : +app.setup.starter;
    if (app.setupMode === 'solo') {
      app.mode = 'solo'; app.me = 0; app.avatars = [myPhoto()]; app.pids = [me().id];
      startMatch(newMatch(settings, [myName()], 0));
    } else if (app.setupMode === 'local') {
      app.mode = 'local'; app.me = null; app.avatars = [myPhoto(), null]; app.pids = [me().id, null];
      const n2 = $('name2').value.trim().slice(0, 16) || 'Gracz 2';
      startMatch(newMatch(settings, [myName(), n2], starter));
    } else {
      app.pendingSettings = settings; app.pendingStarter = starter;
      host();
    }
  });

  $('btnJoinGo').addEventListener('click', () => join($('joinCode').value));
  $('joinCode').addEventListener('keydown', (e) => { if (e.key === 'Enter') join($('joinCode').value); });
  $('joinCode').addEventListener('input', (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });

  $('btnShare').addEventListener('click', async () => {
    const url = location.origin + location.pathname + '?join=' + app.code;
    const text = `Zagrajmy w darta! Kod pokoju: ${app.code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Dart Online', text, url });
      else { await navigator.clipboard.writeText(text + '\n' + url); toast('Skopiowano link', '', 1200); }
    } catch (e) {}
  });

  // link z zaproszeniem: ?join=KOD
  const j = new URLSearchParams(location.search).get('join');
  if (j) {
    $('joinCode').value = j.toUpperCase().slice(0, 5);
    history.replaceState(null, '', location.pathname);
    if (profile.get()) { show('join'); join(j); } else app.pendingJoin = j;
  }
}

/* ---------------- SIEĆ ---------------- */
function needPeer() {
  if (window.Peer) return true;
  modal(`<h3>Brak połączenia</h3><p>Nie udało się wczytać modułu online. Sprawdź internet i odśwież stronę.</p><button class="btn primary" onclick="location.reload()">Odśwież</button>`);
  return false;
}
function randomCode() { let c = ''; for (let i = 0; i < 5; i++) c += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return c; }

function setNet(text, cls) { const n = $('net'); n.textContent = text; n.className = 'net ' + (cls || ''); }

function host() {
  if (!needPeer()) return;
  teardown();
  app.mode = 'host'; app.me = 0; app.leaving = false;
  app.code = randomCode();
  $('lobbyCode').textContent = app.code;
  const st = app.pendingSettings;
  $('lobbySettings').textContent = `${st.start} · do ${st.legs} ${st.legs === 1 ? 'lega' : 'legów'} · ${st.doubleOut ? 'double out' : 'single out'}`;
  $('lobbyStatus').textContent = 'Łączenie z serwerem…'; $('lobbyStatus').className = 'status center';
  show('lobby');
  createHostPeer(app.code, false);
}

// resume = wznowienie meczu po odświeżeniu: ten sam kod pokoju, ponawiaj aż serwer zwolni stary identyfikator
function createHostPeer(code, resume, tries = 0) {
  const peer = new Peer(PEER_PREFIX + code);
  app.peer = peer;
  peer.on('open', () => {
    if (app.peer !== peer) return;
    if (app.S) { setNet(app.conn ? 'online' : 'czekam…', app.conn ? 'ok' : ''); if (resume) toast(`Pokój ${code} znowu otwarty`, '', 1500); return; }
    $('lobbyStatus').textContent = 'Czekam aż kolega dołączy…';
  });
  peer.on('connection', (conn) => {
    conn.on('open', () => {
      if (app.conn && app.conn !== conn) try { app.conn.close(); } catch (e) {}
      app.conn = conn;
      conn.on('data', (m) => hostOnData(m));
      conn.on('close', () => { if (app.conn === conn) { app.conn = null; if (!app.leaving) { setNet('rozłączony', 'bad'); toast('Kolega się rozłączył – może wrócić tym samym kodem', 'red', 2500); } } });
    });
  });
  peer.on('disconnected', () => { if (!app.leaving && !peer.destroyed && app.peer === peer) setTimeout(() => { try { peer.reconnect(); } catch (e) {} }, 1500); });
  peer.on('error', (err) => {
    if (app.peer !== peer) return;
    if (err.type === 'unavailable-id') {
      if (!resume) { host(); return; }                       // nowy pokój: kod zajęty – losuj nowy
      try { peer.destroy(); } catch (e) {}
      if (tries < 30 && !app.leaving) { setNet('odzyskuję pokój…', 'bad'); setTimeout(() => { if (!app.leaving && app.mode === 'host' && app.code === code) createHostPeer(code, true, tries + 1); }, 2000); }
      else { setNet('pokój niedostępny', 'bad'); toast('Nie udało się odzyskać pokoju – spróbuj za chwilę', 'red', 3000); }
      return;
    }
    if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
      if (app.S) setNet('brak sieci…', 'bad');
      else { $('lobbyStatus').textContent = 'Problem z serwerem połączeń – ponawiam…'; $('lobbyStatus').className = 'status center err'; }
      return;
    }
    console.warn('peer error', err.type, err);
  });
}

function hostSend(m) { if (app.conn && app.conn.open) app.conn.send(m); }
function broadcast() { hostSend({ t: 'state', s: app.S }); }

function hostOnData(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') {
    const gname = String(m.name || 'Gość').slice(0, 16);
    app.avatars = [myPhoto(), validPhoto(m.photo)];
    app.pids = [me().id || null, typeof m.pid === 'string' ? m.pid.slice(0, 40) : null];
    hostSend({ t: 'avatars', a: app.avatars, pids: app.pids });
    if (!app.S) {
      startMatch(newMatch(app.pendingSettings, [myName(), gname], app.pendingStarter));
    } else {
      app.S.players[1].name = gname; app.S.seq++;
      toast(`${gname} wrócił do gry`, '', 1400);
      render();
    }
    setNet('online', 'ok');
    saveLive();
    broadcast();
    return;
  }
  if (!app.S) return;
  if (m.t === 'turn') {
    const err = applyTurn(app.S, 1, m.points | 0, m.darts | 0);
    if (err) { hostSend({ t: 'err', msg: err }); broadcast(); return; }
    afterChange();
  } else if (m.t === 'undo') {
    const r = applyUndo(app.S, 1);
    if (r.err) { hostSend({ t: 'err', msg: r.err }); return; }
    app.S = r.s; afterChange();
  } else if (m.t === 'rematch') {
    rematch();
  } else if (m.t === 'bye') {
    toast('Kolega opuścił mecz', 'red', 2500); setNet('rozłączony', 'bad');
    app.conn = null; render();
  }
}

function join(raw) {
  const code = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const status = $('joinStatus');
  if (code.length !== 5) { status.textContent = 'Kod ma 5 znaków'; status.className = 'status err'; return; }
  if (!needPeer()) return;
  teardown();
  app.mode = 'guest'; app.me = 1; app.code = code; app.leaving = false; app.hostLeft = false;
  status.textContent = 'Łączenie…'; status.className = 'status';
  const peer = new Peer();
  app.peer = peer;
  peer.on('open', () => guestConnect());
  peer.on('disconnected', () => { if (!app.leaving && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (e) {} }, 1500); });
  peer.on('error', (err) => {
    if (err.type === 'peer-unavailable') {
      if (app.S) { setNet('czekam…', 'bad'); scheduleRetry(); }
      else { status.textContent = `Nie znaleziono pokoju ${code}. Sprawdź kod lub czy kolega ma otwartą aplikację.`; status.className = 'status err'; }
      return;
    }
    if (!app.S) { status.textContent = 'Błąd połączenia (' + err.type + '). Spróbuj ponownie.'; status.className = 'status err'; }
    else scheduleRetry();
  });
}

function guestConnect() {
  if (app.leaving || !app.peer || app.peer.destroyed) return;
  const conn = app.peer.connect(PEER_PREFIX + app.code, { reliable: true });
  conn.on('open', () => {
    app.conn = conn;
    if (app.S) app.S.seq = 0;   // po ponownym połączeniu przyjmij stan hosta
    conn.send({ t: 'hello', name: myName(), photo: myPhoto(), pid: me().id || null });
    setNet('online', 'ok');
  });
  conn.on('data', (m) => guestOnData(m));
  conn.on('close', () => {
    if (app.conn === conn) app.conn = null;
    if (!app.leaving && !app.hostLeft) { setNet('łączę…', 'bad'); if (app.S) { toast('Utracono połączenie – łączę ponownie', 'red', 2000); render(); } scheduleRetry(); }
  });
}
function scheduleRetry() {
  clearTimeout(app.retryTimer);
  app.retryTimer = setTimeout(() => { if (!app.conn && !app.leaving) guestConnect(); }, 3000);
}

function guestOnData(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'state') {
    const first = !app.S;
    if (app.S && m.s.seq < app.S.seq && m.s.winner == null && app.S.winner == null) return;
    app.S = m.s;
    if (first) { show('game'); app.shownSeq = app.S.lastEvent ? app.S.lastEvent.seq : 0; }
    closeModalIfNotEnd();
    render(); announce(); saveLive();
  } else if (m.t === 'avatars' && Array.isArray(m.a)) {
    app.avatars = m.a.slice(0, 2).map(validPhoto);
    if (Array.isArray(m.pids)) app.pids = m.pids.slice(0, 2).map((x) => (typeof x === 'string' ? x.slice(0, 40) : null));
    if (app.S) render();
  } else if (m.t === 'err') {
    if (app.S) app.S.seq = 0;   // przyjmij poprawiony stan od hosta
    toast(m.msg, 'red', 2200); buzz(150);
  } else if (m.t === 'bye') {
    app.hostLeft = true; clearTimeout(app.retryTimer); setNet('host wyszedł', 'bad');
    if (app.S) render();
    modal(`<h3>Kolega opuścił mecz</h3><p>Pokój został zamknięty.</p><button class="btn primary" id="mHome">Wróć do menu</button>`);
    $('mHome').onclick = () => { teardown(); show('home'); };
  }
}

function teardown() {
  app.leaving = true;
  clearTimeout(app.retryTimer);
  try { if (app.conn && app.conn.open) app.conn.send({ t: 'bye' }); } catch (e) {}
  const peer = app.peer;
  setTimeout(() => { try { peer && peer.destroy(); } catch (e) {} }, 150);
  app.peer = null; app.conn = null; app.S = null; app.entry = ''; app.endedId = null;
  clearLive();
  closeModal();
}

/* ---------------- AKCJE GRACZA ---------------- */
function startMatch(S) {
  app.S = S; app.entry = ''; app.shownSeq = S.lastEvent ? S.lastEvent.seq : 0;
  closeModal(); show('game'); render(); saveLive();
  if (app.mode === 'local' || app.mode === 'solo') setNet(app.mode === 'solo' ? 'trening' : 'lokalnie', '');
}

function myTurn() {
  const S = app.S;
  if (!S || S.winner != null) return false;
  if (app.mode === 'local' || app.mode === 'solo') return true;
  if (app.mode === 'guest' && !app.conn) return false;
  return S.current === app.me;
}

function submit(points, coDarts) {
  const S = app.S;
  if (!myTurn()) return;
  const p = S.current;
  const pl = S.players[p];
  // checkout: zapytaj, którą lotką (do statystyk)
  if (coDarts == null && points === pl.score) {
    const md = minDarts(pl.score, S.settings.doubleOut);
    if (md && md < 3) { askCheckoutDarts(points, md); return; }
  }
  // walidacja lokalna (ta sama funkcja co u hosta)
  const test = JSON.parse(JSON.stringify(S));
  const err = applyTurn(test, p, points, coDarts);
  if (err) { flashErr(err); return; }

  app.entry = '';
  if (app.mode === 'guest') {
    app.conn.send({ t: 'turn', points, darts: coDarts || 0 });
    // optymistycznie pokaż wynik od razu
    app.S = test; render();
    return;
  }
  applyTurn(S, p, points, coDarts);
  afterChange();
}

function askCheckoutDarts(points, md) {
  const btn = (n) => `<button class="btn ${n === md ? 'primary' : ''}" data-d="${n}" ${n < md ? 'disabled' : ''}>${n}</button>`;
  modal(`<h3>Checkout ${points}! 🎯</h3><p>Którą lotką zakończyłeś?</p><div class="mrow">${btn(1)}${btn(2)}${btn(3)}</div><button class="btn ghost" data-d="x">Anuluj</button>`);
  $('mbox').querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
    closeModal();
    if (b.dataset.d !== 'x') submit(points, +b.dataset.d);
  }));
}

function undo() {
  const S = app.S; if (!S) return;
  if (app.mode === 'guest') { if (app.conn) app.conn.send({ t: 'undo' }); return; }
  const r = applyUndo(S, app.mode === 'host' ? 0 : null);
  if (r.err) { flashErr(r.err); return; }
  app.S = r.s; afterChange();
}

function rematch() {
  const S = app.S; if (!S) return;
  if (app.mode === 'guest') { app.conn && app.conn.send({ t: 'rematch' }); return; }
  const starter = (S.matchStarter + 1) % S.players.length;
  const N = newMatch(S.settings, S.players.map((p) => p.name), starter);
  N.seq = S.seq + 1;
  app.S = N; app.entry = ''; closeModal(); afterChange();
}

function afterChange() {
  render(); announce(); saveLive();
  if (app.mode === 'host') broadcast();
}

function flashErr(msg) {
  const e = $('entryVal'); e.classList.remove('err'); void e.offsetWidth; e.classList.add('err');
  toast(msg, 'red', 2000); buzz(120);
}

/* ---------------- RENDER ---------------- */
function render() {
  const S = app.S; if (!S) return;
  const dO = S.settings.doubleOut;
  $('legInfo').textContent = `${S.settings.start} · Leg ${S.leg} · do ${S.settings.legs} ${S.settings.legs === 1 ? 'lega' : 'wygranych'}`;

  $('players').style.gridTemplateColumns = S.players.length === 1 ? '1fr' : '1fr 1fr';
  $('players').innerHTML = S.players.map((pl, i) => {
    const active = i === S.current && S.winner == null;
    const co = pl.score <= 170 ? checkout(pl.score, dO) : null;
    const pips = '●'.repeat(pl.legs) + '○'.repeat(Math.max(0, S.settings.legs - pl.legs));
    const meTag = app.me === i && S.players.length > 1 ? '<span class="me">TY</span>' : '';
    const last = pl.last == null ? '' : `<div class="plast ${pl.last === 'BUST' ? 'bust' : ''}">${pl.last === 'BUST' ? 'BUST' : pl.last}</div>`;
    return `<div class="pcard ${active ? 'active' : ''}">
      <div class="pname"><span class="who">${avatarHTML(app.avatars[i], pl.name)}<span class="n">${esc(pl.name)}${meTag}</span></span><span class="legs">${S.settings.legs <= 7 ? pips : pl.legs}</span></div>
      ${last}
      <div class="pscore">${pl.score}</div>
      <div class="phint">${co ? co.join(' · ') : ''}</div>
      <div class="pstats"><span>Śr. <b>${avg(pl.st.pts, pl.st.darts)}</b></span><span>Lotki <b>${pl.legDarts}</b></span></div>
    </div>`;
  }).join('');

  const mine = myTurn();
  const cur = S.players[S.current];
  const msg = $('turnMsg');
  if (S.winner != null) { msg.textContent = 'Koniec meczu'; msg.className = 'turnmsg'; }
  else if (app.mode === 'local') { msg.textContent = `Rzuca: ${cur.name}`; msg.className = 'turnmsg mine'; }
  else if (app.mode === 'guest' && !app.conn) { msg.textContent = 'Brak połączenia z hostem…'; msg.className = 'turnmsg'; }
  else if (mine) { msg.textContent = 'Twoja kolejka – wpisz wynik 3 lotek'; msg.className = 'turnmsg mine'; }
  else { msg.textContent = `Rzuca ${cur.name}…`; msg.className = 'turnmsg'; }

  $('v-game').classList.toggle('locked', !mine);
  $('entryVal').textContent = app.entry || '0';

  // przycisk "zakończ" = wpisz dokładnie resztę
  const chk = $('btnCheck');
  const coNow = mine && cur.score <= 170 && checkout(cur.score, dO);
  chk.textContent = coNow ? `✓ ${cur.score}` : '';
  chk.disabled = !coNow;

  // cofnij: lokalnie zawsze, online tylko swój ostatni rzut
  const top = S.undo[S.undo.length - 1];
  $('btnUndo').disabled = !top || ((app.mode === 'host' || app.mode === 'guest') && top.by !== app.me);

  if (S.winner != null) { app.endedId = S.id; recordMatch(); showEnd(); }
  else {
    if ($('mbox').dataset.end) closeModal();
    if (app.endedId && app.endedId === S.id) { unrecordMatch(S.id); app.endedId = null; }
  }
}

function buildPad() {
  $('quick').innerHTML = QUICK.map((v) => `<button data-q="${v}">${v}</button>`).join('') + `<button data-q="0" class="bust">0</button>`;
  $('quick').addEventListener('click', (e) => { const b = e.target.closest('[data-q]'); if (b) submit(+b.dataset.q); });
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'del', '0', 'ok'];
  $('pad').innerHTML = keys.map((k) => `<button data-k="${k}" class="${k === 'ok' ? 'ok' : k === 'del' ? 'del' : ''}">${k === 'del' ? '⌫' : k === 'ok' ? 'OK' : k}</button>`).join('');
  $('pad').addEventListener('click', (e) => { const b = e.target.closest('[data-k]'); if (b) key(b.dataset.k); });
  $('btnUndo').addEventListener('click', undo);
  $('btnCheck').addEventListener('click', () => { if (app.S) submit(app.S.players[app.S.current].score); });
  $('btnLeave').addEventListener('click', () => {
    modal(`<h3>Wyjść z meczu?</h3><p>${app.mode === 'local' || app.mode === 'solo' ? 'Niedokończony mecz nie trafi do statystyk.' : 'Kolega zobaczy, że opuściłeś grę.'}</p>
      <div class="mrow"><button class="btn" id="mNo">Zostań</button><button class="btn primary" id="mYes">Wyjdź</button></div>`);
    $('mNo').onclick = closeModal;
    $('mYes').onclick = () => { teardown(); renderChip(); show('home'); };
  });
  document.addEventListener('keydown', (e) => {
    if (!app.S || $('v-game').classList.contains('hidden') || !$('modal').classList.contains('hidden')) return;
    if (/^[0-9]$/.test(e.key)) key(e.key);
    else if (e.key === 'Backspace') key('del');
    else if (e.key === 'Enter') key('ok');
  });
}

function key(k) {
  if (!myTurn()) return;
  if (k === 'del') app.entry = app.entry.slice(0, -1);
  else if (k === 'ok') { if (app.entry !== '') submit(parseInt(app.entry, 10)); return; }
  else if (app.entry.length < 3) app.entry = (app.entry === '0' ? '' : app.entry) + k;
  $('entryVal').textContent = app.entry || '0';
}

function announce() {
  const S = app.S, ev = S && S.lastEvent;
  if (!ev || ev.seq <= app.shownSeq) return;
  app.shownSeq = ev.seq;
  const name = S.players[ev.p] ? S.players[ev.p].name : '';
  const other = app.mode !== 'local' && ev.p !== app.me;
  if (ev.type === 'leg') { toast(`Leg dla ${name}! 🎯 (${ev.legDarts} lotek)`, 'gold', 2200); buzz([80, 60, 80]); }
  else if (ev.type === 'bust') toast(`${other ? name + ': ' : ''}BUST`, 'red', 1100);
  else if (ev.type === 'turn' && ev.points === 180) { toast('ONE HUNDRED AND EIGHTY! 🔥', 'gold', 2000); buzz([60, 40, 60, 40, 200]); }
  else if (ev.type === 'turn' && other) { toast(`${name}: ${ev.points}`, '', 1000); }
  else if (ev.type === 'undo' && other) toast(`${name} cofnął rzut`, '', 1200);
  if (other && ev.type !== 'match' && S.current === app.me) buzz(40);

  // sędzia: wynik kolejki, potem "X, you require N", jeśli następny gracz może zamknąć
  const parts = [];
  if (ev.type === 'turn') parts.push(callScore(ev.points));
  else if (ev.type === 'bust') parts.push('Bust! No score');
  else if (ev.type === 'leg') parts.push(`Game shot, and the leg, ${name}`);
  else if (ev.type === 'match') parts.push(`Game shot, and the match, ${name}`);
  if ((ev.type === 'turn' || ev.type === 'bust') && S.winner == null) {
    const nx = S.players[S.current];
    if (nx && checkout(nx.score, S.settings.doubleOut)) parts.push(`${nx.name}, you require ${nx.score}`);
  }
  caller.say(parts);
}

function closeModalIfNotEnd() { if (app.S && app.S.winner == null && $('mbox').dataset.end) closeModal(); }

function showEnd() {
  const S = app.S;
  const W = S.players[S.winner];
  const rows = [
    ['Legi', (p) => p.legs],
    ['Średnia (3 lotki)', (p) => avg(p.st.pts, p.st.darts)],
    ['Średnia 1. 9 lotek', (p) => avg(p.st.f9pts, p.st.f9darts)],
    ['Najwyższy rzut', (p) => p.st.hi],
    ['100+', (p) => p.st.t100],
    ['140+', (p) => p.st.t140],
    ['180', (p) => p.st.t180],
    ['Najlepszy checkout', (p) => p.st.bestCo || '–'],
    ['Rzucone lotki', (p) => p.st.darts],
  ];
  const head = `<tr><th></th>${S.players.map((p, i) => `<th class="${i === S.winner ? 'win' : ''}">${esc(p.name)}</th>`).join('')}</tr>`;
  const body = rows.map(([l, f]) => `<tr><td>${l}</td>${S.players.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`).join('');
  const youWon = app.mode === 'local' ? null : S.winner === app.me;
  const solo = app.mode === 'solo';
  const vs = S.players.map((p, i) => avatarHTML(app.avatars[i], p.name)).join('<b class="muted">vs</b>');
  const top = S.undo[S.undo.length - 1];
  const canUndoEnd = !!top && (app.mode === 'local' || app.mode === 'solo' || top.by === app.me) && !(app.mode === 'guest' && !app.conn);
  const title = solo ? 'Trening zakończony!' : youWon === null ? esc(W.name) + ' wygrywa!' : youWon ? 'Wygrałeś!' : esc(W.name) + ' wygrywa';
  modal(`<div class="vs">${vs}</div>
    <h3>${solo ? '🎯' : '🏆'} ${title}</h3>
    <p>${solo ? `${S.players[0].legs} ${S.players[0].legs === 1 ? 'leg' : 'legi'} · ${S.players[0].st.darts} lotek` : S.players.map((p) => p.legs).join(' : ') + ' w legach'}</p>
    <table class="stats">${head}${body}</table>
    <p class="small">${profile.deleted().includes(S.id) ? 'Ta gra została usunięta z historii' : '✓ Zapisano w statystykach profilu'}</p>
    ${canUndoEnd ? `<button class="btn ghost" id="mUndo">↶ Cofnij ostatni rzut</button>` : ''}
    <div class="mrow"><button class="btn" id="mMenu">Menu</button><button class="btn primary" id="mRe">${solo ? 'Jeszcze raz' : 'Rewanż'}</button></div>`);
  if (canUndoEnd) $('mUndo').onclick = () => { $('mUndo').disabled = true; undo(); };
  $('mbox').dataset.end = '1';
  $('mMenu').onclick = () => { teardown(); renderChip(); show('home'); };
  $('mRe').onclick = () => { rematch(); if (app.mode === 'guest') { $('mRe').disabled = true; $('mRe').textContent = 'Czekam…'; } };
}

/* ---------------- PWA ---------------- */
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault(); deferredInstall = e;
  const h = $('installHint');
  h.innerHTML = '<button class="btn ghost" id="btnInstall">📲 Zainstaluj aplikację</button>';
  $('btnInstall').onclick = async () => { deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; h.innerHTML = ''; };
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

/* ---------------- START ---------------- */
$('modal').addEventListener('click', (e) => { if (e.target.id === 'modal' && !$('mbox').dataset.end) closeModal(); });
(function ensureProfileId() { const p = profile.get(); if (p && !p.id) { p.id = uid(); profile.save(p); } })();
initProfile();
renderChip();
renderResume();
renderVoiceBtn();
$('btnResume').addEventListener('click', resumeLive);
$('btnDiscard').addEventListener('click', () => {
  modal(`<h3>Porzucić mecz?</h3><p>Niedokończony mecz nie trafi do statystyk.</p>
    <div class="mrow"><button class="btn" id="mNo">Anuluj</button><button class="btn primary" id="mYes">Porzuć</button></div>`);
  $('mNo').onclick = closeModal;
  $('mYes').onclick = () => { clearLive(); closeModal(); };
});
$('btnVoice').addEventListener('click', () => caller.set(!caller.on));
show(profile.get() ? 'home' : 'welcome');
initMenu();
buildPad();

// iPhone: brak automatycznej instalacji – pokaż instrukcję
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (isIOS && !standalone) $('installHint').innerHTML = '<div class="ios-hint">📲 <b>Zainstaluj na iPhonie:</b> w Safari dotknij <b>Udostępnij</b> (kwadrat ze strzałką) → <b>Do ekranu początkowego</b>.</div>';
