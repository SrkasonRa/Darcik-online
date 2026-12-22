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
const DOUBLES_PREF = [20, 16, 18, 12, 10, 8, 19, 17, 14, 13, 15, 11, 9, 7, 6, 5, 4, 3, 2, 1]
  .map((n) => ({ l: 'D' + n, v: n * 2 })).concat([{ l: 'Bull', v: 50 }]);
// kolejność = jak bardzo "typowa" jest dana lotka do ustawienia (niżej = lepiej)
const SETUP = [];
for (let n = 20; n >= 15; n--) SETUP.push({ l: 'T' + n, v: n * 3 });
SETUP.push({ l: '25', v: 25 }, { l: 'Bull', v: 50 });
for (let n = 20; n >= 1; n--) SETUP.push({ l: String(n), v: n });
for (let n = 14; n >= 1; n--) SETUP.push({ l: 'T' + n, v: n * 3 });
for (let n = 20; n >= 1; n--) SETUP.push({ l: 'D' + n, v: n * 2 });
SETUP.forEach((d, i) => (d.r = i));
DOUBLES_PREF.forEach((d, i) => (d.r = i));

const coCache = new Map();
function checkout(rem, doubleOut) {
  const key = rem + (doubleOut ? 'd' : 's');
  if (coCache.has(key)) return coCache.get(key);
  let best = null, bestR = Infinity;
  const fin = doubleOut ? DOUBLES_PREF : SETUP;
  if (rem > 0 && rem <= 180) {
    for (const f of fin) if (f.v === rem && f.r < bestR) { best = [f.l]; bestR = f.r; }
    if (!best) for (const f of fin) for (const a of SETUP) {
      if (a.v + f.v === rem && a.r + f.r < bestR) { best = [a.l, f.l]; bestR = a.r + f.r; }
    }
    if (!best) for (const f of fin) for (const a of SETUP) {
      const need = rem - f.v - a.v; if (need <= 0) continue;
      for (const b of SETUP) if (b.v === need && b.r >= a.r && a.r + b.r + f.r < bestR) { best = [a.l, b.l, f.l]; bestR = a.r + b.r + f.r; }
    }
  }
  coCache.set(key, best);
  return best;
}
const minDarts = (rem, dO) => { const c = checkout(rem, dO); return c ? c.length : null; };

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
  me: null,       // indeks gracza na tym urządzeniu (null = lokalnie oba)
  S: null,        // stan meczu
  peer: null, conn: null, code: null,
  entry: '', shownSeq: 0, leaving: false, retryTimer: null,
  setup: { start: 501, legs: 3, out: 'double', starter: '0' },
  setupMode: 'create',
};

/* ---------------- PROFIL (lokalny, bez hasła) ---------------- */
const PROFILE_KEY = 'dart.profile', HIST_KEY = 'dart.history';
const profile = {
  get() { try { return JSON.parse(localStorage.getItem(PROFILE_KEY)); } catch (e) { return null; } },
  save(p) { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); },
  history() { try { return JSON.parse(localStorage.getItem(HIST_KEY)) || []; } catch (e) { return []; } },
  saveHistory(h) { localStorage.setItem(HIST_KEY, JSON.stringify(h.slice(0, 1000))); },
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
  const h = profile.history();
  if (h.some((m) => m.id === S.id)) return;
  const idx = app.me == null ? 0 : app.me;
  const pl = S.players[idx];
  const opp = S.players.filter((_, i) => i !== idx);
  h.unshift({
    id: S.id, date: Date.now(),
    mode: app.mode === 'host' || app.mode === 'guest' ? 'online' : app.mode,
    opp: opp.map((o) => o.name).join(', '), won: S.winner === idx,
    legsFor: pl.legs, legsAgainst: opp.length ? Math.max(...opp.map((o) => o.legs)) : 0,
    start: S.settings.start, legsTarget: S.settings.legs, ...pl.st,
  });
  profile.saveHistory(h);
  renderChip();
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

function renderChip() {
  const p = me(), a = aggregate(profile.history());
  $('profileChip').innerHTML = `${avatarHTML(p.photo, p.name)}
    <div><div class="pc-name">${esc(p.name)}</div><div class="pc-sub">${a.n ? `${a.n} ${a.n === 1 ? 'mecz' : 'meczów'} · śr. ${avg(a.pts, a.darts)}` : 'Twój profil i statystyki'}</div></div>
    <span class="pc-go">›</span>`;
}

let statMode = 'all';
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
  $('historyList').innerHTML = list.length ? list.slice(0, 40).map((m) => {
    const res = m.mode === 'solo' ? ['s', '✓'] : m.won ? ['w', 'W'] : ['l', 'P'];
    const d = new Date(m.date).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
    const title = m.mode === 'solo' ? `Trening ${m.start}` : `vs ${esc(m.opp)} · ${m.legsFor}:${m.legsAgainst}`;
    return `<div class="hrow"><span class="res ${res[0]}">${res[1]}</span>
      <div class="hmid"><div>${title}</div><div>${MODE_LABEL[m.mode] || ''} · ${m.start} · ${d}</div></div>
      <div class="havg">${avg(m.pts, m.darts)}<small>średnia</small></div></div>`;
  }).join('') : '<p class="muted center small">Brak rozegranych meczów – czas rzucać! 🎯</p>';
}

function openProfile() {
  const p = me();
  $('profAvatar').innerHTML = avatarHTML(p.photo, p.name);
  $('profName').value = p.name;
  $('profSince').textContent = 'Profil od ' + new Date(p.created || Date.now()).toLocaleDateString('pl-PL');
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
  $('segStatMode').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    $('segStatMode').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    statMode = b.dataset.v; renderStats();
  }));

  // kopia zapasowa
  $('btnExport').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ v: 1, profile: me(), history: profile.history() })], { type: 'application/json' });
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
      profile.save(d.profile); profile.saveHistory(d.history); closeModal(); openProfile(); toast('Wczytano', '', 1200);
    };
  });
}

/* ---------------- WIDOKI ---------------- */
function show(view) {
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('hidden', v.id !== 'v-' + view));
  if (view === 'game') keepAwake(true); else keepAwake(false);
}

let toastT;
function toast(text, cls = '', ms = 1500) {
  const t = $('toast');
  t.textContent = text; t.className = 'toast show ' + cls;
  clearTimeout(toastT); toastT = setTimeout(() => (t.className = 'toast ' + cls), ms);
}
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
      app.mode = 'solo'; app.me = 0; app.avatars = [myPhoto()];
      startMatch(newMatch(settings, [myName()], 0));
    } else if (app.setupMode === 'local') {
      app.mode = 'local'; app.me = null; app.avatars = [myPhoto(), null];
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

  const peer = new Peer(PEER_PREFIX + app.code);
  app.peer = peer;
  peer.on('open', () => {
    if (app.S) { setNet('online', 'ok'); return; }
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
  peer.on('disconnected', () => { if (!app.leaving && !peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (e) {} }, 1500); });
  peer.on('error', (err) => {
    if (err.type === 'unavailable-id') { host(); return; }        // kod zajęty – losuj nowy
    if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
      $('lobbyStatus').textContent = 'Problem z serwerem połączeń – ponawiam…'; $('lobbyStatus').className = 'status center err';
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
    hostSend({ t: 'avatars', a: app.avatars });
    if (!app.S) {
      startMatch(newMatch(app.pendingSettings, [myName(), gname], app.pendingStarter));
    } else {
      app.S.players[1].name = gname; app.S.seq++;
      toast(`${gname} wrócił do gry`, '', 1400);
      render();
    }
    setNet('online', 'ok');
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
    conn.send({ t: 'hello', name: myName(), photo: myPhoto() });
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
    render(); announce();
  } else if (m.t === 'avatars' && Array.isArray(m.a)) {
    app.avatars = m.a.slice(0, 2).map(validPhoto);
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
  app.peer = null; app.conn = null; app.S = null; app.entry = '';
  closeModal();
}

/* ---------------- AKCJE GRACZA ---------------- */
function startMatch(S) {
  app.S = S; app.entry = ''; app.shownSeq = S.lastEvent ? S.lastEvent.seq : 0;
  closeModal(); show('game'); render();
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
  render(); announce();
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

  if (S.winner != null) { recordMatch(); showEnd(); }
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
  const title = solo ? 'Trening zakończony!' : youWon === null ? esc(W.name) + ' wygrywa!' : youWon ? 'Wygrałeś!' : esc(W.name) + ' wygrywa';
  modal(`<div class="vs">${vs}</div>
    <h3>${solo ? '🎯' : '🏆'} ${title}</h3>
    <p>${solo ? `${S.players[0].legs} ${S.players[0].legs === 1 ? 'leg' : 'legi'} · ${S.players[0].st.darts} lotek` : S.players.map((p) => p.legs).join(' : ') + ' w legach'}</p>
    <table class="stats">${head}${body}</table>
    <p class="small">✓ Zapisano w statystykach profilu</p>
    <div class="mrow"><button class="btn" id="mMenu">Menu</button><button class="btn primary" id="mRe">${solo ? 'Jeszcze raz' : 'Rewanż'}</button></div>`);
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
initProfile();
renderChip();
show(profile.get() ? 'home' : 'welcome');
initMenu();
buildPad();

// iPhone: brak automatycznej instalacji – pokaż instrukcję
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
if (isIOS && !standalone) $('installHint').innerHTML = '<div class="ios-hint">📲 <b>Zainstaluj na iPhonie:</b> w Safari dotknij <b>Udostępnij</b> (kwadrat ze strzałką) → <b>Do ekranu początkowego</b>.</div>';
