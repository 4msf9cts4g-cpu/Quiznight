// QuizNacht Online: Spiellogik, läuft im Browser am Fernseher.
// Die Handys verbinden sich per Peer-to-Peer (PeerJS) direkt mit dieser Seite.
(() => {
const QPR = 2; // Fragen pro Runde
const SPEED = +(new URLSearchParams(location.search).get('speed')) || 1; // nur zum Testen
const FRAGEN = window.QN_FRAGEN, SCHAETZ = window.QN_SCHAETZ, WOERTER = window.QN_WOERTER;
const FRAGEN18 = window.QN_FRAGEN_UE18 || {}, PARTY = window.QN_PARTY || { nie: [], eher: [], nie18: [], eher18: [] };
const ALLQ = Object.assign({}, FRAGEN, FRAGEN18);
const MINIDATA = window.QN_MINI || { activity: { panto: ['Pinguin'], erkl: ['Kater'], zeich: ['Haus'] }, gruppenspiele: [], kategorien: ['Biersorten'] };
const TEAMS = [{ n: 'Team Sekt', c: '#ffc93c' }, { n: 'Team Korn', c: '#4fe3c1' }, { n: 'Team Glühwein', c: '#ff4d8d' }];
const rhex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2, '0')).join('');
let JOIN_URL = '';
// Bereits gespielte Fragen, Schätzfragen und Malbegriffe bleiben im Browser gespeichert,
// damit sie auch nach einem Neuladen oder in der nächsten Partie nicht wiederkommen.
const MEM = (() => { try { return JSON.parse(localStorage.getItem('qn_used2') || '{}'); } catch (e) { return {}; } })();
function saveUsed() { try { localStorage.setItem('qn_used2', JSON.stringify({ used: G.used, usedEst: G.usedEst, usedWords: G.usedWords, usedParty: G.usedParty, usedAct: G.usedAct, usedGroup: G.usedGroup })); } catch (e) {} }

// ---------- Mini-Hub: ersetzt Socket.IO ----------
class Sock {
  constructor(send) { this.h = {}; this.rooms = new Set(); this.send = send; }
  on(ev, fn) { (this.h[ev] = this.h[ev] || []).push(fn); }
  emit(ev, data) { try { this.send(ev, data); } catch (e) {} }
  join(r) { this.rooms.add(r); }
  _recv(ev, args) { (this.h[ev] || []).forEach(f => { try { f(...args); } catch (e) { console.error(e); } }); }
}
const HUB = {
  socks: new Set(), onConn: null,
  on(ev, fn) { if (ev === 'connection') this.onConn = fn; },
  emit(ev, d) { for (const s of this.socks) s.emit(ev, d); },
  to(room) { return { emit: (ev, d) => { for (const s of this.socks) if (s.rooms.has(room)) s.emit(ev, d); } }; },
  roomSize(room) { let n = 0; for (const s of this.socks) if (s.rooms.has(room)) n++; return n; },
  add(s) { this.socks.add(s); this.onConn(s); },
  remove(s) { if (!this.socks.has(s)) return; this.socks.delete(s); s.rooms.clear(); s._recv('disconnect', []); }
};

// ---------- Hilfen ----------
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const ms = sec => sec * 1000 / SPEED;
const COLORS = ['#ff4d8d', '#ffc93c', '#4fe3c1', '#6aa8ff', '#b67cff', '#ff8a3c', '#7be07b', '#ff6b6b', '#3cd6ff', '#f2e86b', '#e08bd6', '#9ad0c2'];
const norm = s => String(s).toLowerCase().trim()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]/g, '');
function lev(a, b) {
  const m = a.length, n = b.length, d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

// ---------- Spielzustand ----------
let G = null, T = null, nextFn = null, pidCounter = 0;
const tokens = {}; // token -> pid

function reset(keepPlayers) {
  const players = keepPlayers && G ? G.players : {};
  for (const p of Object.values(players)) { p.score = 0; p.gain = 0; p.rg = 0; p.draws = 0; p.acts = 0; p.sips = 0; p.wrong = 0; }
  G = {
    phase: 'lobby', rounds: G ? G.rounds : 6, lvl: G ? G.lvl : 'locker', round: 0, players,
    teams: G ? G.teams : 0, ue18: G ? G.ue18 : false, party: null, usedParty: G ? G.usedParty : (MEM.usedParty || {}), usedAct: G ? G.usedAct : (MEM.usedAct || {}), usedGroup: G ? G.usedGroup : (MEM.usedGroup || []),
    give: null, giveDone: null, card: null, cardBag: [], finalDrink: null,
    cat: null, catOpts: [], votes: {}, usedCats: [],
    q: null, qi: 0, answers: {}, results: null, qStart: 0, double: false,
    deadline: 0, dur: 0, mini: null, miniBag: [],
    used: G ? G.used : (MEM.used || {}), usedEst: G ? G.usedEst : (MEM.usedEst || []), usedWords: G ? G.usedWords : (MEM.usedWords || [])
  };
}
reset(false);

const act = () => Object.values(G.players).filter(p => p.on);

function after(sec, fn) {
  clearTimeout(T);
  nextFn = fn;
  G.dur = ms(sec);
  G.deadline = Date.now() + G.dur;
  T = setTimeout(() => { nextFn = null; fn(); }, G.dur);
}
function skip() { if (nextFn) { clearTimeout(T); const f = nextFn; nextFn = null; f(); } }

let bT = null;
function bc(now = true) {
  if (now) { clearTimeout(bT); bT = null; HUB.emit('state', pub()); }
  else if (!bT) bT = setTimeout(() => { bT = null; HUB.emit('state', pub()); }, 120);
}

function pub() {
  return {
    phase: G.phase, now: Date.now(), deadline: G.deadline, dur: G.dur,
    rounds: G.rounds, round: G.round, double: G.double, url: JOIN_URL, lvl: G.lvl,
    give: G.give, card: G.card, finalDrink: G.finalDrink, teams: G.teams, teamDefs: TEAMS.slice(0, G.teams), ue18: G.ue18,
    party: G.party ? partyPub() : null,
    players: Object.values(G.players).map(p => ({ id: p.id, name: p.name, color: p.color, score: p.score, gain: p.gain, rg: p.rg, on: p.on, sips: p.sips || 0, team: G.teams ? p.team : null })),
    cat: G.cat, catOpts: G.catOpts, votes: G.votes, qi: G.qi, qn: QPR,
    q: G.q ? { id: G.q.id, cat: G.q.cat, text: G.q.text, opts: G.q.opts } : null,
    answered: Object.keys(G.answers),
    results: G.results,
    mini: G.mini ? miniPub() : null
  };
}

// ---------- Quiz ----------
function startGame(rounds) {
  reset(true);
  assignTeams(false);
  G.rounds = rounds;
  G.round = 1;
  vote();
}

function remaining(c) { return ALLQ[c].length - (G.used[c] || []).length; }
const catList = () => Object.keys(FRAGEN).concat(G.ue18 ? Object.keys(FRAGEN18) : []);

function vote() {
  G.phase = 'vote';
  G.double = G.round === G.rounds;
  for (const p of Object.values(G.players)) { p.rg = 0; p.gain = 0; }
  const all = catList();
  let cats = all.filter(c => !G.usedCats.slice(-4).includes(c));
  if (cats.length < 3) cats = all;
  cats.forEach(c => { if (remaining(c) < QPR) G.used[c] = []; });
  G.catOpts = shuffle(cats).slice(0, 3);
  G.votes = {}; G.results = null; G.q = null; G.mini = null;
  after(15, endVote);
  bc();
}

function castVote(pid, i) {
  if (G.phase !== 'vote' || ![0, 1, 2].includes(i)) return;
  G.votes[pid] = i;
  if (act().every(p => G.votes[p.id] != null) && G.dur > ms(1.5)) after(1.2, endVote);
  bc();
}

function endVote() {
  const cnt = [0, 0, 0];
  Object.values(G.votes).forEach(i => cnt[i]++);
  const max = Math.max(...cnt);
  G.cat = G.catOpts[pick([0, 1, 2].filter(i => cnt[i] === max))];
  G.usedCats.push(G.cat);
  G.phase = 'catShow';
  G.qi = 0;
  after(3.5, question);
  bc();
}

function pickQ(c) {
  const used = G.used[c] || (G.used[c] = []);
  const free = ALLQ[c].map((_, i) => i).filter(i => !used.includes(i));
  const i = pick(free);
  used.push(i);
  saveUsed();
  const [text, ...a] = ALLQ[c][i];
  const order = shuffle([0, 1, 2, 3]);
  return { id: rhex(4), cat: c, text, opts: order.map(k => a[k]), correct: order.indexOf(0) };
}

function question() {
  G.q = pickQ(G.cat);
  G.answers = {}; G.results = null;
  G.phase = 'question';
  G.qStart = Date.now();
  for (const p of Object.values(G.players)) p.gain = 0;
  after(20, reveal);
  bc();
}

function answer(pid, i) {
  if (G.phase !== 'question' || G.answers[pid] != null || ![0, 1, 2, 3].includes(i)) return;
  G.answers[pid] = { i, t: Date.now() - G.qStart };
  if (act().every(p => G.answers[p.id])) after(1, reveal);
  bc();
}

function reveal() {
  const total = ms(20), picks = {}, pts = {};
  for (const p of Object.values(G.players)) {
    const a = G.answers[p.id];
    if (!a) continue;
    picks[p.id] = a.i;
    let n = 0;
    if (a.i === G.q.correct) {
      n = Math.round((500 + 500 * Math.max(0, 1 - a.t / total)) / 10) * 10;
      if (G.double) n *= 2;
    }
    pts[p.id] = n; p.gain = n; p.score += n; p.rg += n;
  }
  const dr = {};
  for (const p of act()) if (!pts[p.id]) { dr[p.id] = sip(1); drink(p.id, dr[p.id]); p.wrong = (p.wrong || 0) + 1; }
  G.results = { correct: G.q.correct, picks, pts, drink: dr };
  G.phase = 'reveal';
  after(7, () => { G.qi++; if (G.qi < QPR) question(); else scores(); });
  bc();
}

function scores() {
  G.phase = 'scores';
  after(8, () => give(roundWinner(), sip(2), 'hat die Runde gewonnen', () => maybeExtra(nextAfterRound)));
  bc();
}

function nextAfterRound() {
  if (G.round >= G.rounds) return final();
  return miniStart();
}

function teamTotals(key) {
  return TEAMS.slice(0, G.teams).map((t, i) => { const m = Object.values(G.players).filter(p => p.team === i); return { i, ...t, members: m, v: m.reduce((s, p) => s + (p[key] || 0), 0) }; });
}
function smallestTeam() { const c = Array(G.teams).fill(0); Object.values(G.players).forEach(p => { if (p.team != null && p.team < G.teams) c[p.team]++; }); return c.indexOf(Math.min(...c)); }
function assignTeams(all) {
  const ps = Object.values(G.players);
  if (!G.teams) { ps.forEach(p => p.team = null); return; }
  if (all) { ps.forEach(p => p.team = null); shuffle(ps).forEach(p => p.team = smallestTeam()); }
  else ps.forEach(p => { if (p.team == null || p.team >= G.teams) p.team = smallestTeam(); });
}
function roundWinner() {
  if (G.teams) {
    const ts = teamTotals('rg').filter(t => t.members.some(p => p.on));
    if (!ts.length) return null;
    const max = Math.max(...ts.map(t => t.v));
    if (max <= 0) return null;
    const best = pick(ts.filter(t => t.v === max));
    const on = best.members.filter(p => p.on);
    const top = Math.max(...on.map(p => p.rg));
    return pick(on.filter(p => p.rg === top)).id;
  }
  const list = act().filter(p => p.rg > 0);
  if (!list.length) return null;
  const max = Math.max(...list.map(p => p.rg));
  return pick(list.filter(p => p.rg === max)).id;
}

// ---------- Trinken ----------
const sip = n => G.lvl === 'party' ? n : Math.max(1, Math.ceil(n / 2));
const sw = n => { const a = sip(n); return a === 1 ? '1 Schluck' : a + ' Schlücke'; };
function drink(pid, n) { const p = G.players[pid]; if (p) p.sips = (p.sips || 0) + n; }

function give(from, n, reason, done) {
  const g = from && G.players[from];
  const others = g ? act().filter(p => p.id !== from && (!G.teams || p.team !== g.team)) : [];
  if (!g || !g.on || !others.length) return done();
  G.give = { from, n, left: n, alloc: {}, reason, targets: others.map(p => p.id) };
  G.giveDone = done;
  G.phase = 'give';
  after(20, () => finishGive(true));
  bc();
}
function giveTo(pid, target) {
  const g = G.give;
  if (G.phase !== 'give' || !g || pid !== g.from || !g.targets.includes(target) || g.left <= 0) return;
  g.alloc[target] = (g.alloc[target] || 0) + 1;
  g.left--;
  drink(target, 1);
  if (g.left === 0) after(3, () => finishGive(false));
  bc();
}
function finishGive(auto) {
  const g = G.give;
  if (auto && g && g.left > 0) {
    const others = act().filter(p => g.targets.includes(p.id));
    while (g.left > 0 && others.length) { const t = pick(others).id; g.alloc[t] = (g.alloc[t] || 0) + 1; drink(t, 1); g.left--; }
    g.auto = true;
    after(3.5, () => finishGive(false));
    return bc();
  }
  const d = G.giveDone;
  G.give = null; G.giveDone = null;
  d();
}

const CARDS = [
  { need: [], f: () => ({ title: 'Prost!', t: `Alle stoßen an und trinken ${sw(1)}.` }) },
  { need: ['L'], f: () => ({ title: 'Einsam an der Spitze', t: `{L} führt gerade und trinkt ${sw(2)}. Oben ist es kalt.` }) },
  { need: ['Z'], f: () => ({ title: 'Aufholjagd', t: `{Z} liegt hinten und sucht sich jemanden aus, der ${sw(2)} trinkt.` }) },
  { need: ['A'], f: () => ({ title: 'Wasserfall', t: `{A} fängt an zu trinken, dann reihum alle anderen. Niemand hört auf, bevor die Person vor ihm aufhört.` }) },
  { need: ['A', 'B'], f: () => ({ title: 'Schnick, Schnack, Schnuck', t: `{A} gegen {B}, best of three. Wer verliert, trinkt ${sw(2)}.` }) },
  { need: ['A', 'B'], f: () => ({ title: 'Quizmaster', t: `{A} stellt {B} eine eigene Quizfrage. Richtig beantwortet: {A} trinkt ${sw(2)}. Falsch: {B} trinkt ${sw(2)}.` }) },
  { need: ['A', 'B'], f: () => ({ title: 'Kategorie-Duell', t: `{A} und {B} nennen abwechselnd ${pick(['Biersorten', 'Cocktails', 'Automarken', 'Länder in Europa', 'Fußballvereine', 'Käsesorten', 'Schlagerstars'])}. Wer zuerst nichts mehr weiß, trinkt ${sw(2)}.` }) },
  { need: ['W'], f: () => ({ title: 'Fehlerkultur', t: `{W} hatte bisher die meisten falschen Antworten. Zum Trost trinken alle anderen ${sw(1)}.` }) },
  { need: ['D'], f: () => ({ title: 'Durststrecke', t: `{D} hat bisher am meisten getrunken und darf ${sw(2)} verteilen.` }) },
  { need: ['A', 'B'], f: () => ({ title: 'Starrduell', t: `{A} und {B} schauen sich in die Augen. Wer zuerst lacht oder wegschaut, trinkt ${sw(2)}.` }) },
  { need: ['A'], f: () => ({ title: 'Trinkspruch', t: `{A} hält einen kurzen Trinkspruch auf das neue Jahr. Danach trinken alle ${sw(1)}.` }) },
  { need: ['A'], f: () => ({ title: 'Neue Regel', t: `{A} ist ab sofort Daumenmaster: Legt {A} den Daumen auf den Tisch, machen alle nach. Der Letzte trinkt ${sw(1)}.` }) },
  { need: [], f: () => ({ title: 'Neue Regel', t: `Bis zum nächsten Minispiel sind die Wörter „Ja“ und „Nein“ verboten. Jeder Ausrutscher kostet ${sw(1)}.` }) },
  { need: [], f: () => ({ title: 'Nullrunde', t: `Alle, die in der letzten Runde keine einzige Frage richtig hatten, trinken ${sw(2)}.` }) },
  { need: ['A'], f: () => ({ title: 'Vorsatz', t: `{A}, verrate deinen Vorsatz für das neue Jahr. Glaubt die Mehrheit nicht dran, trinkst du ${sw(1)}.` }) },
  { need: ['A'], f: () => ({ title: 'Joker', t: `{A} darf sich eine Person aussuchen. Diese Person beantwortet die nächste Frage für {A} mit. Ist sie falsch, trinken beide.` }) },
  { need: ['A', 'B'], f: () => ({ title: 'Synchron', t: `{A} und {B} trinken gleichzeitig ${sw(2)}, während sie sich tief in die Augen schauen. Wer zuerst lacht, trinkt noch einen Schluck.` }) },
  { need: ['A'], f: () => ({ title: 'Imitator', t: `{A} imitiert jemanden aus der Runde, bis es erraten wird. Wer zuerst richtig rät, darf ${sw(2)} verteilen.` }) },
  { need: [], f: () => ({ title: 'Handy-Check', t: `Wer als Letztes eine Nachricht verschickt hat, liest sie laut vor oder trinkt ${sw(2)}.` }) },
  { need: ['A'], f: () => ({ title: 'Zungenbrecher', t: `{A} sagt dreimal schnell „Fischers Fritz fischt frische Fische“. Bei einem Fehler trinkt {A} ${sw(2)}.` }) },
  { need: [], u18: 1, f: () => ({ title: 'Ü18: Ehrlich sein', t: `Alle, die schon mal in der Öffentlichkeit rumgeknutscht haben, trinken ${sw(1)}.` }) },
  { need: ['A', 'B'], u18: 1, f: () => ({ title: 'Ü18: Anmache', t: `{A} probiert bei {B} die schlechteste Anmache, die ihm einfällt. Muss {B} lachen, trinkt {B} ${sw(2)}, sonst {A}.` }) },
  { need: ['A'], u18: 1, f: () => ({ title: 'Ü18: Wahrheit', t: `{A}, wo war der ungewöhnlichste Ort, an dem du jemanden geküsst hast? Antworten oder ${sw(3)} trinken.` }) },
  { need: ['A', 'B'], u18: 1, f: () => ({ title: 'Ü18: Bussi', t: `{A} gibt {B} ein Bussi auf die Wange. Wer nicht mag, trinkt einfach ${sw(2)}.` }) },
  { need: ['A'], u18: 1, f: () => ({ title: 'Ü18: Erster Kuss', t: `{A} erzählt in drei Sätzen vom ersten Kuss. Wer dabei kichert, trinkt ${sw(1)}.` }) },
  { need: [], u18: 1, f: () => ({ title: 'Ü18: Tinder-Check', t: `Alle, die schon mal ein Date über eine App hatten, trinken ${sw(1)}. Die Person mit dem schlimmsten Date erzählt davon.` }) }
];

// ---------- Partyrunden: Ich hab noch nie / Wer würde eher ----------
function maybeExtra(done) {
  if (G.round >= G.rounds || Math.random() > 0.8) return done();
  if (Math.random() < 0.5 && partyRound(done)) return;
  maybeCard(done);
}
function partyRound(done) {
  const pl = act();
  if (pl.length < 2) return false;
  const kind = pl.length >= 3 && Math.random() < 0.5 ? 'eher' : 'nie';
  const pool = PARTY[kind].concat(G.ue18 ? PARTY[kind + '18'] : []);
  if (!pool.length) return false;
  const used = G.usedParty[kind] || (G.usedParty[kind] = []);
  let free = pool.filter(t => !used.includes(t));
  if (!free.length) { G.usedParty[kind] = []; free = pool; }
  const text = pick(free);
  G.usedParty[kind].push(text);
  saveUsed();
  G.party = { kind, text, votes: {}, step: 'ask', done, ue18: !PARTY[kind].includes(text) };
  G.phase = 'party';
  after(kind === 'eher' ? 25 : 20, partyEnd);
  bc();
  return true;
}
function partyAnswer(pid, v) {
  const P = G.party;
  if (G.phase !== 'party' || !P || P.step !== 'ask') return;
  if (P.kind === 'eher') { if (!G.players[v]) return; } else v = !!v;
  P.votes[pid] = v;
  if (act().every(p => P.votes[p.id] != null) && G.dur > ms(1.5)) after(1.2, partyEnd);
  bc();
}
function partyEnd() {
  const P = G.party;
  P.step = 'result';
  if (P.kind === 'eher') {
    const cnt = {};
    Object.values(P.votes).forEach(id => cnt[id] = (cnt[id] || 0) + 1);
    const max = Math.max(0, ...Object.values(cnt));
    P.tally = cnt;
    P.drinkers = max > 0 ? Object.keys(cnt).filter(id => cnt[id] === max) : [];
    P.n = sip(2);
  } else {
    P.drinkers = Object.keys(P.votes).filter(id => P.votes[id] === true);
    P.n = sip(1);
  }
  P.drinkers.forEach(id => drink(id, P.n));
  after(10, () => { const d = P.done; G.party = null; d(); });
  bc();
}
function partyPub() {
  const P = G.party;
  return { kind: P.kind, text: P.text, step: P.step, ue18: P.ue18, voted: Object.keys(P.votes), tally: P.step === 'result' ? P.tally || null : null, drinkers: P.step === 'result' ? P.drinkers : null, n: P.n || null, yes: P.step === 'result' && P.kind === 'nie' ? P.drinkers : null };
}

function maybeCard(done) {
  if (G.round >= G.rounds || Math.random() > 0.7) return done();
  const pl = act();
  if (pl.length < 2) return done();
  const byScore = [...pl].sort((a, b) => b.score - a.score);
  const [A, B] = shuffle(pl);
  const names = { A: A.id, B: B.id };
  if (byScore[0].score > byScore[1].score) names.L = byScore[0].id;
  if (byScore[byScore.length - 1].score < byScore[byScore.length - 2].score) names.Z = byScore[byScore.length - 1].id;
  const mw = [...pl].sort((a, b) => (b.wrong || 0) - (a.wrong || 0));
  if ((mw[0].wrong || 0) > (mw[1].wrong || 0)) names.W = mw[0].id;
  const ms = [...pl].sort((a, b) => (b.sips || 0) - (a.sips || 0));
  if ((ms[0].sips || 0) > (ms[1].sips || 0)) names.D = ms[0].id;
  if (!G.cardBag.length) G.cardBag = shuffle(CARDS.map((_, i) => i));
  let idx = G.cardBag.findIndex(i => CARDS[i].need.every(k => names[k]) && (!CARDS[i].u18 || G.ue18));
  if (idx < 0) return done();
  const c = CARDS[G.cardBag.splice(idx, 1)[0]].f();
  G.card = { ...c, names };
  G.phase = 'card';
  after(30, () => { G.card = null; done(); });
  bc();
}

function final() {
  clearTimeout(T); nextFn = null;
  G.phase = 'final'; G.deadline = 0; G.mini = null;
  if (G.teams) {
    const ts = teamTotals('score').filter(t => t.members.some(p => p.on)).sort((a, b) => a.v - b.v);
    G.finalDrink = ts.length > 1 && ts[0].v < ts[1].v ? { ids: ts[0].members.filter(p => p.on).map(p => p.id), team: ts[0].i, n: sip(3) } : null;
  } else {
    const pl = [...act()].sort((a, b) => a.score - b.score);
    G.finalDrink = pl.length > 1 && pl[0].score < pl[1].score ? { ids: [pl[0].id], n: sip(3) } : null;
  }
  if (G.finalDrink) G.finalDrink.ids.forEach(id => drink(id, G.finalDrink.n));
  bc();
}

// ---------- Minispiele ----------
const MINI_INFO = {
  schaetzen: { n: 'Schätzen', d: 'Drei Schätzfragen. Tippt eure Zahl ins Handy. Wer am nächsten dran ist, holt die meisten Punkte.' },
  tippen: { n: 'Tipp-Rennen', d: 'Zehn Sekunden lang so schnell wie möglich auf den großen Knopf tippen. Eure Figur rennt auf dem Fernseher.' },
  reaktion: { n: 'Reaktion', d: 'Drei Runden. Wird euer Handy grün, sofort tippen! Wer zu früh tippt, bekommt eine Strafzeit.' },
  malen: { n: 'Montagsmaler', d: 'Einer malt auf dem Handy, das Bild erscheint live auf dem Fernseher. Alle anderen tippen ihre Lösung ein. Schnell sein lohnt sich.' },
  activity: { n: 'Activity', d: 'Einer bekommt Begriffe aufs Handy und muss sie pantomimisch darstellen, erklären oder auf Papier zeichnen. Alle anderen rufen laut. Jeder übersprungene Begriff kostet einen Schluck.' },
  wuerfel: { n: 'Würfelglück', d: 'Alle würfeln per Handy. Die niedrigste Summe trinkt. Ein Pasch darf verteilen, Doppel-Eins heißt: alle trinken. Zwei Runden.' },
  ring: { n: 'Kartenkreis', d: 'Reihum zieht jeder per Handy eine Karte. Jede Karte hat eine Trinkregel. Wer den vierten König zieht, leert den Königsbecher.' },
  hoeher: { n: 'Höher oder tiefer', d: 'Ist die nächste Karte höher oder tiefer? Alle tippen gleichzeitig aufs Handy. Wer falsch liegt, trinkt. Fünf Karten.' },
  klatsch: { n: 'Gruppenspiel', d: 'Ein klassisches Partyspiel ohne Handy. Danach stimmt ihr per Handy ab, wer verkackt hat. Der Verlierer trinkt ordentlich.' }
};
const LADDER = [600, 400, 300, 200, 150];

function award(list, better, ladder = LADDER, rest = 100) {
  list.sort(better);
  let rank = 0;
  list.forEach((e, i) => {
    if (i > 0 && better(list[i - 1], e) !== 0) rank = i;
    e.pts = ladder[rank] ?? rest;
    const p = G.players[e.id];
    if (p) { p.score += e.pts; p.rg += e.pts; }
  });
  return list;
}

function miniStart() {
  const forced = new URLSearchParams(location.search).get('minis'); // nur zum Testen
  if (!G.miniBag.length) G.miniBag = forced ? forced.split(',').reverse() : shuffle(Object.keys(MINI_INFO));
  let t = G.miniBag.pop();
  if (['malen', 'ring', 'klatsch', 'activity'].includes(t) && act().length < 2) t = 'tippen';
  for (const p of Object.values(G.players)) p.rg = 0;
  G.mini = { type: t, step: 'intro' };
  G.phase = 'mini';
  after(9, () => MINI[t].start());
  bc();
}

function miniResult() {
  G.mini.step = 'result';
  const pl = act();
  let winner = null, losers = [];
  if (G.teams) {
    const ts = teamTotals('rg').filter(t => t.members.some(p => p.on));
    if (ts.length > 1) {
      const max = Math.max(...ts.map(t => t.v)), min = Math.min(...ts.map(t => t.v));
      if (max > min) {
        const best = pick(ts.filter(t => t.v === max)).members.filter(p => p.on);
        const top = Math.max(...best.map(p => p.rg));
        winner = pick(best.filter(p => p.rg === top)).id;
        losers = ts.filter(t => t.v === min).flatMap(t => t.members.filter(p => p.on).map(p => p.id));
        losers.forEach(id => drink(id, sip(2)));
      }
    }
  } else if (pl.length > 1) {
    const max = Math.max(...pl.map(p => p.rg)), min = Math.min(...pl.map(p => p.rg));
    if (max > min) {
      winner = pick(pl.filter(p => p.rg === max)).id;
      losers = pl.filter(p => p.rg === min).map(p => p.id);
      losers.forEach(id => drink(id, sip(2)));
    }
  }
  G.mini.drink = { losers, n: sip(2) };
  after(8, () => {
    G.mini = null;
    give(winner, sip(2), 'hat das Minispiel gewonnen', () => {
      if (G.round >= G.rounds) return final();
      G.round++; vote();
    });
  });
  bc();
}

const SUITS = ['♠', '♥', '♦', '♣'];
const newDeck = () => shuffle(SUITS.flatMap(s => [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map(v => ({ v, s }))));
const roll = () => 1 + Math.floor(Math.random() * 6);
function takeFrom(list, usedArr) {
  let free = list.filter(x => !usedArr.includes(x));
  if (!free.length) { usedArr.length = 0; free = list.slice(); }
  const x = pick(free); usedArr.push(x); saveUsed(); return x;
}
function ringRule(card, who, kings) {
  const v = card.v;
  if (v === 14) return ['Wasserfall', `{A} fängt an zu trinken, dann reihum alle. Keiner hört auf, bevor die Person vor ihm aufhört.`];
  if (v === 2) return ['Du', `{A} sucht sich jemanden aus, der ${sw(2)} trinkt.`];
  if (v === 3) return ['Ich', `{A} trinkt ${sw(2)}.`];
  if (v === 4) return ['Boden', `Alle berühren sofort den Boden. Wer zuletzt unten ist, trinkt ${sw(1)}.`];
  if (v === 5) return ['Jungs', `Alle Männer trinken ${sw(1)}.`];
  if (v === 6) return ['Mädels', `Alle Frauen trinken ${sw(1)}.`];
  if (v === 7) return ['Himmel', `Alle strecken sofort eine Hand nach oben. Wer zuletzt oben ist, trinkt ${sw(1)}.`];
  if (v === 8) return ['Trinkbuddy', `{A} wählt einen Trinkbuddy. Bis zum Spielende trinkt der Buddy immer mit, wenn {A} trinkt.`];
  if (v === 9) return ['Reim', `{A} sagt ein Wort, reihum wird gereimt. Wer keinen Reim findet, trinkt ${sw(2)}.`];
  if (v === 10) return ['Kategorie', `{A} nennt eine Kategorie, reihum nennt jeder einen Begriff. Wer stockt, trinkt ${sw(2)}.`];
  if (v === 11) return ['Neue Regel', `{A} stellt eine Regel auf, die bis zum Spielende gilt. Wer sie bricht, trinkt ${sw(1)}.`];
  if (v === 12) return ['Fragenmeister', `{A} ist Fragenmeister. Wer {A} bis zur nächsten Dame eine Frage beantwortet, trinkt ${sw(1)}.`];
  return kings >= 4 ? ['Vierter König!', `{A} hat den vierten König gezogen und leert den Königsbecher in der Mitte. Prost!`]
    : ['König', `{A} schüttet einen Schluck des eigenen Getränks in den Königsbecher in der Mitte. König ${kings} von 4.`];
}

const MINI = {
  activity: {
    start() { const M = G.mini; M.turns = Math.min(2, act().length); M.turn = 0; this.turn(); },
    turn() {
      const M = G.mini, c = act();
      const min = Math.min(...c.map(p => p.acts || 0));
      const perf = pick(c.filter(p => (p.acts || 0) === min));
      perf.acts = (perf.acts || 0) + 1;
      Object.assign(M, { perf: perf.id, mode: pick(['panto', 'erkl', 'zeich']), ok: 0, skip: 0, step: 'ready', word: null });
      after(8, () => { M.step = 'run'; this.next(); after(60, () => this.end()); bc(); });
      bc();
    },
    next() {
      const M = G.mini;
      const used = G.usedAct[M.mode] || (G.usedAct[M.mode] = []);
      M.word = takeFrom(MINIDATA.activity[M.mode], used);
      HUB.to('p:' + M.perf).emit('secret', { word: M.word });
    },
    hit(pid, ok) {
      const M = G.mini;
      if (M.step !== 'run' || pid !== M.perf) return;
      if (ok) M.ok++; else M.skip++;
      this.next();
      bc();
    },
    end() {
      const M = G.mini, p = G.players[M.perf];
      M.step = 'done';
      const pts = M.ok * 150;
      if (p) { p.score += pts; p.rg += pts; }
      M.pts = pts;
      M.sipN = M.skip + (M.ok < 2 ? sip(2) : 0);
      if (M.sipN) drink(M.perf, M.sipN);
      after(7, () => { M.turn++; if (M.turn < M.turns) this.turn(); else miniResult(); });
      bc();
    }
  },

  wuerfel: {
    start() { const M = G.mini; M.r = 0; this.round(); },
    round() { const M = G.mini; M.r++; M.rolls = {}; M.events = []; M.step = 'roll'; after(20, () => this.end()); bc(); },
    roll(pid) {
      const M = G.mini;
      if (M.step !== 'roll' || M.rolls[pid]) return;
      M.rolls[pid] = [roll(), roll()];
      if (act().every(p => M.rolls[p.id])) after(1.5, () => this.end());
      bc();
    },
    end() {
      const M = G.mini;
      act().forEach(p => { if (!M.rolls[p.id]) M.rolls[p.id] = [roll(), roll()]; });
      const sums = Object.entries(M.rolls).map(([id, d]) => ({ id, d, s: d[0] + d[1] }));
      const min = Math.min(...sums.map(x => x.s)), max = Math.max(...sums.map(x => x.s));
      const ev = [];
      if (min < max) {
        const lo = sums.filter(x => x.s === min).map(x => x.id);
        lo.forEach(id => drink(id, sip(2)));
        ev.push({ ids: lo, t: `niedrigste Summe, trinkt ${sw(2)}` });
        sums.filter(x => x.s === max).forEach(x => { const p = G.players[x.id]; if (p) { p.score += 200; p.rg += 200; } });
        ev.push({ ids: sums.filter(x => x.s === max).map(x => x.id), t: 'höchste Summe, +200 Punkte' });
      }
      sums.forEach(x => {
        if (x.d[0] === 1 && x.d[1] === 1) { act().forEach(p => drink(p.id, sip(1))); ev.push({ ids: [x.id], t: `Doppel-Eins! Alle trinken ${sw(1)}` }); }
        else if (x.d[0] === 6 && x.d[1] === 6) { act().filter(p => p.id !== x.id).forEach(p => drink(p.id, sip(2))); ev.push({ ids: [x.id], t: `Doppel-Sechs! Alle anderen trinken ${sw(2)}` }); }
        else if (x.d[0] === x.d[1]) ev.push({ ids: [x.id], t: `Pasch! Verteilt ${sw(x.d[0])}` });
      });
      M.events = ev; M.step = 'res';
      after(9, () => { if (M.r < 2) this.round(); else miniResult(); });
      bc();
    }
  },

  ring: {
    start() {
      const M = G.mini;
      M.deck = newDeck(); M.kings = 0; M.order = shuffle(act().map(p => p.id)); M.idx = 0;
      M.total = Math.max(4, Math.min(8, M.order.length));
      this.turn();
    },
    turn() {
      const M = G.mini;
      M.cur = M.order[M.idx % M.order.length];
      if (!G.players[M.cur] || !G.players[M.cur].on) { const on = act(); M.cur = on.length ? pick(on).id : M.cur; }
      M.card = null; M.rule = null; M.step = 'draw';
      after(15, () => this.draw(M.cur));
      bc();
    },
    draw(pid) {
      const M = G.mini;
      if (M.step !== 'draw' || pid !== M.cur) return;
      M.card = M.deck.pop();
      if (M.card.v === 13) M.kings++;
      M.rule = ringRule(M.card, pid, M.kings);
      if (M.card.v === 3) drink(pid, sip(2));
      if (M.card.v === 13 && M.kings >= 4) { drink(pid, sip(3)); M.kings = 0; }
      M.step = 'show';
      after(25, () => { M.idx++; if (M.idx < M.total) this.turn(); else miniResult(); });
      bc();
    }
  },

  hoeher: {
    start() { const M = G.mini; M.deck = newDeck(); M.card = M.deck.pop(); M.r = 0; this.ask(); },
    ask() { const M = G.mini; M.r++; M.guesses = {}; M.prev = null; M.wrong = null; M.step = 'guess'; after(15, () => this.reveal()); bc(); },
    guess(pid, v) {
      const M = G.mini;
      if (M.step !== 'guess' || !['h', 't'].includes(v)) return;
      M.guesses[pid] = v;
      if (act().every(p => M.guesses[p.id])) after(1, () => this.reveal());
      bc();
    },
    reveal() {
      const M = G.mini, next = M.deck.pop();
      const ok = next.v > M.card.v ? 'h' : next.v < M.card.v ? 't' : 'x';
      M.wrong = act().filter(p => M.guesses[p.id] !== ok).map(p => p.id);
      M.wrong.forEach(id => drink(id, ok === 'x' ? sip(2) : sip(1)));
      act().filter(p => !M.wrong.includes(p.id)).forEach(p => { p.score += 100; p.rg += 100; });
      M.same = ok === 'x';
      M.prev = M.card; M.card = next; M.step = 'reveal';
      after(6, () => { if (M.r < 5) this.ask(); else miniResult(); });
      bc();
    }
  },

  klatsch: {
    start() {
      const M = G.mini;
      const list = MINIDATA.gruppenspiele.length ? MINIDATA.gruppenspiele : [{ n: 'Klatsch-Zählen', t: 'Reihum zählen, bei jeder 7 klatschen.' }];
      const g = takeFrom(list.map(x => x.n), G.usedGroup);
      const game = list.find(x => x.n === g);
      M.game = { n: game.n, t: game.t.replace('{K}', pick(MINIDATA.kategorien || ['Biersorten'])) };
      M.starter = pick(act()).id;
      M.step = 'play';
      after(120, () => this.vote());
      bc();
    },
    vote() { const M = G.mini; M.step = 'vote'; M.votes = {}; after(20, () => this.res()); bc(); },
    voteFor(pid, t) {
      const M = G.mini;
      if (M.step !== 'vote' || !G.players[t]) return;
      M.votes[pid] = t;
      if (act().every(p => M.votes[p.id])) after(1, () => this.res());
      bc();
    },
    res() {
      const M = G.mini, cnt = {};
      Object.values(M.votes).forEach(id => cnt[id] = (cnt[id] || 0) + 1);
      const max = Math.max(0, ...Object.values(cnt));
      M.tally = cnt;
      M.losers = max ? Object.keys(cnt).filter(id => cnt[id] === max) : [];
      M.losers.forEach(id => drink(id, sip(3)));
      M.n = sip(3);
      M.step = 'vres';
      after(8, miniResult);
      bc();
    }
  },

  schaetzen: {
    start() {
      const M = G.mini;
      let free = SCHAETZ.map((_, i) => i).filter(i => !G.usedEst.includes(i));
      if (free.length < 3) { G.usedEst = []; free = SCHAETZ.map((_, i) => i); }
      M.items = shuffle(free).slice(0, 3);
      G.usedEst.push(...M.items);
      saveUsed();
      M.idx = 0;
      this.ask();
    },
    ask() {
      const M = G.mini, it = SCHAETZ[M.items[M.idx]];
      M.step = 'input'; M.q = it.q; M.unit = it.einheit || ''; M.answer = null; M.guesses = {}; M.list = null;
      after(25, () => this.reveal());
      bc();
    },
    guess(pid, v) {
      const M = G.mini;
      v = Number(String(v).replace(/\./g, '').replace(',', '.'));
      if (M.step !== 'input' || !isFinite(v)) return;
      M.guesses[pid] = v;
      if (act().every(p => M.guesses[p.id] != null)) after(1, () => this.reveal());
      bc();
    },
    reveal() {
      const M = G.mini, it = SCHAETZ[M.items[M.idx]];
      M.step = 'reveal'; M.answer = it.a; M.hint = it.info || '';
      const list = Object.entries(M.guesses).map(([id, v]) => ({ id, v, diff: Math.abs(v - it.a) }));
      M.list = award(list, (a, b) => a.diff - b.diff, [300, 200, 100], 0);
      after(9, () => { M.idx++; if (M.idx < 3) this.ask(); else miniResult(); });
      bc();
    }
  },

  tippen: {
    start() {
      const M = G.mini;
      M.taps = {}; act().forEach(p => M.taps[p.id] = 0);
      M.step = 'ready';
      after(4, () => {
        M.step = 'go';
        after(10, () => {
          M.step = 'done';
          M.list = award(Object.entries(M.taps).map(([id, v]) => ({ id, v })), (a, b) => b.v - a.v);
          after(6, miniResult);
          bc();
        });
        bc();
      });
      bc();
    },
    tap(pid) {
      const M = G.mini, p = G.players[pid];
      if (M.step !== 'go' || !p) return;
      const now = Date.now();
      if (now - (p.lastTap || 0) < 40) return; // Schutz gegen Autoklicker
      p.lastTap = now;
      M.taps[pid] = (M.taps[pid] || 0) + 1;
      bc(false);
    }
  },

  reaktion: {
    start() { const M = G.mini; M.r = 0; M.sum = {}; this.round(); },
    round() {
      const M = G.mini;
      M.r++; M.tap = {}; M.step = 'wait';
      after(2 + Math.random() * 3, () => this.go());
      bc();
    },
    go() {
      const M = G.mini;
      M.step = 'go'; M.goT = Date.now();
      if (act().every(p => M.tap[p.id])) after(0.5, () => this.end());
      else after(3, () => this.end());
      bc();
    },
    react(pid) {
      const M = G.mini;
      if (M.tap[pid]) return;
      if (M.step === 'wait') M.tap[pid] = { ms: 1500, early: true };
      else if (M.step === 'go') M.tap[pid] = { ms: Date.now() - M.goT };
      else return;
      if (M.step === 'go' && act().every(p => M.tap[p.id])) after(0.8, () => this.end());
      bc();
    },
    end() {
      const M = G.mini;
      act().forEach(p => { if (!M.tap[p.id]) M.tap[p.id] = { ms: 1500, miss: true }; });
      for (const [id, t] of Object.entries(M.tap)) M.sum[id] = (M.sum[id] || 0) + t.ms;
      M.step = 'rres';
      after(4.5, () => {
        if (M.r < 3) return this.round();
        M.step = 'done';
        M.list = award(Object.entries(M.sum).map(([id, v]) => ({ id, v })), (a, b) => a.v - b.v);
        after(6, miniResult);
        bc();
      });
      bc();
    }
  },

  malen: {
    start() {
      const M = G.mini;
      M.turns = Math.min(2, act().length); M.turn = 0;
      this.turn();
    },
    turn() {
      const M = G.mini;
      const cands = act();
      const min = Math.min(...cands.map(p => p.draws || 0));
      const drawer = pick(cands.filter(p => (p.draws || 0) === min));
      drawer.draws = (drawer.draws || 0) + 1;
      let free = WOERTER.filter(w => !G.usedWords.includes(w));
      if (!free.length) { G.usedWords = []; free = WOERTER; }
      M.word = pick(free); G.usedWords.push(M.word);
      saveUsed();
      M.drawer = drawer.id; M.strokes = []; M.guessed = []; M.feed = [];
      M.step = 'draw';
      HUB.emit('strokes', []);
      HUB.to('p:' + drawer.id).emit('secret', { word: M.word });
      after(80, () => this.endTurn());
      bc();
    },
    stroke(pid, seg) {
      const M = G.mini;
      if (M.step !== 'draw' || pid !== M.drawer || !seg || !Array.isArray(seg.p) || seg.p.length > 200 || M.strokes.length > 5000) return;
      const clean = { c: String(seg.c).slice(0, 9), w: Math.min(0.05, Math.max(0.002, +seg.w || 0.01)), p: seg.p.map(([x, y]) => [+(+x).toFixed(4), +(+y).toFixed(4)]) };
      M.strokes.push(clean);
      HUB.to('tv').emit('stroke', clean);
    },
    clear(pid) {
      const M = G.mini;
      if (M.step !== 'draw' || pid !== M.drawer) return;
      M.strokes = [];
      HUB.to('tv').emit('strokes', []);
    },
    guess(pid, text, sock) {
      const M = G.mini;
      if (M.step !== 'draw' || pid === M.drawer || M.guessed.includes(pid)) return;
      const g = norm(text), w = norm(M.word);
      if (!g) return;
      if (g === w || (w.length > 5 && lev(g, w) <= 1)) {
        M.guessed.push(pid);
        const pts = Math.max(150, 500 - 100 * (M.guessed.length - 1));
        const p = G.players[pid], d = G.players[M.drawer];
        p.score += pts; p.rg += pts;
        if (d) { d.score += 150; d.rg += 150; }
        sock.emit('guessResult', { ok: true, pts });
        const others = act().filter(x => x.id !== M.drawer);
        if (others.every(x => M.guessed.includes(x.id))) after(2, () => this.endTurn());
      } else {
        M.feed.push({ id: pid, t: String(text).trim().slice(0, 30) });
        M.feed = M.feed.slice(-6);
        sock.emit('guessResult', { ok: false });
      }
      bc();
    },
    endTurn() {
      const M = G.mini;
      M.step = 'word';
      after(5.5, () => { M.turn++; if (M.turn < M.turns) this.turn(); else miniResult(); });
      bc();
    }
  }
};

function miniPub() {
  const M = G.mini, o = { type: M.type, step: M.step, info: MINI_INFO[M.type], drink: M.drink || null };
  if (M.type === 'schaetzen') Object.assign(o, { idx: M.idx, q: M.q, unit: M.unit, answer: M.answer, hint: M.hint, list: M.list, guessed: Object.keys(M.guesses || {}) });
  if (M.type === 'tippen') Object.assign(o, { taps: M.taps, list: M.list });
  if (M.type === 'reaktion') Object.assign(o, { r: M.r, list: M.list, sum: M.sum, tap: M.step === 'rres' || M.step === 'done' ? M.tap : Object.fromEntries(Object.keys(M.tap || {}).map(k => [k, M.tap[k].early ? { early: true } : {}])) });
  if (M.type === 'activity') Object.assign(o, { turn: M.turn, turns: M.turns, perf: M.perf, mode: M.mode, ok: M.ok, skip: M.skip, word: M.step === 'done' ? M.word : null, pts: M.pts, sipN: M.sipN });
  if (M.type === 'wuerfel') Object.assign(o, { r: M.r, rolls: M.rolls, events: M.events });
  if (M.type === 'ring') Object.assign(o, { idx: M.idx, total: M.total, cur: M.cur, card: M.card, rule: M.rule, kings: M.kings, left: M.deck ? M.deck.length : 0 });
  if (M.type === 'hoeher') Object.assign(o, { r: M.r, card: M.card, prev: M.prev, guessed: Object.keys(M.guesses || {}), wrong: M.wrong, same: M.same, guesses: M.step === 'reveal' ? M.guesses : null });
  if (M.type === 'klatsch') Object.assign(o, { game: M.game, starter: M.starter, voted: Object.keys(M.votes || {}), tally: M.tally, losers: M.losers, n: M.n });
  if (M.type === 'malen') Object.assign(o, { turn: M.turn, turns: M.turns, drawer: M.drawer, guessed: M.guessed, feed: M.feed, word: M.step === 'word' ? M.word : null, len: M.word ? M.word.length : 0 });
  return o;
}

// ---------- Verbindungen ----------
HUB.on('connection', s => {
  s.on('tv', () => {
    s.join('tv');
    s.emit('state', pub());
    if (G.mini && G.mini.type === 'malen') s.emit('strokes', G.mini.strokes || []);
  });
  s.on('tv:start', o => {
    if (G.phase !== 'lobby' || act().length < 2) return;
    const r = typeof o === 'object' && o ? o.rounds : o;
    if (o && (o.lvl === 'party' || o.lvl === 'locker')) G.lvl = o.lvl;
    startGame([4, 6, 8].includes(r) ? r : 6);
  });
  s.on('tv:next', () => skip());
  s.on('tv:teams', n => { if (G.phase === 'lobby' && [0, 2, 3].includes(n)) { G.teams = n; assignTeams(true); bc(); } });
  s.on('tv:shuffle', () => { if (G.phase === 'lobby' && G.teams) { assignTeams(true); bc(); } });
  s.on('tv:ue18', on => { if (G.phase === 'lobby') { G.ue18 = !!on; bc(); } });
  s.on('tv:new', () => { clearTimeout(T); nextFn = null; reset(true); bc(); });
  s.on('tv:kick', id => {
    if (G.phase !== 'lobby' || !G.players[id]) return;
    delete G.players[id];
    for (const t in tokens) if (tokens[t] === id) delete tokens[t];
    HUB.to('p:' + id).emit('kicked');
    bc();
  });

  s.on('join', (data, cb) => {
    if (typeof cb !== 'function') return;
    const token = data && typeof data.token === 'string' ? data.token : null;
    let name = data && typeof data.name === 'string' ? data.name.trim().replace(/\s+/g, ' ').slice(0, 14) : '';
    let pid = token && tokens[token] && G.players[tokens[token]] ? tokens[token] : null;
    let tok = token;
    if (!pid) {
      if (!name) return cb({ need: 'name' });
      if (Object.keys(G.players).length >= 12) return cb({ error: 'Das Spiel ist voll (12 Spieler).' });
      const names = Object.values(G.players).map(p => p.name.toLowerCase());
      let base = name, n = 2;
      while (names.includes(name.toLowerCase())) name = `${base} ${n++}`;
      const usedC = Object.values(G.players).map(p => p.color);
      pid = 'p' + (++pidCounter);
      tok = rhex(12);
      tokens[tok] = pid;
      G.players[pid] = { id: pid, name, color: COLORS.find(c => !usedC.includes(c)) || pick(COLORS), score: 0, gain: 0, rg: 0, draws: 0, on: true, team: null };
      if (G.teams) G.players[pid].team = smallestTeam();
    }
    s.pid = pid;
    s.join('p:' + pid);
    G.players[pid].on = true;
    cb({ token: tok, pid });
    if (G.mini && G.mini.type === 'malen' && G.mini.drawer === pid && G.mini.step === 'draw') s.emit('secret', { word: G.mini.word });
    if (G.mini && G.mini.type === 'activity' && G.mini.perf === pid && G.mini.step === 'run') s.emit('secret', { word: G.mini.word });
    bc();
  });

  const P = () => s.pid && G.players[s.pid] ? s.pid : null;
  s.on('vote', i => P() && castVote(s.pid, i));
  s.on('party', v => P() && partyAnswer(s.pid, v));
  s.on('act', ok => P() && G.mini && G.mini.type === 'activity' && MINI.activity.hit(s.pid, !!ok));
  s.on('roll', () => P() && G.mini && G.mini.type === 'wuerfel' && MINI.wuerfel.roll(s.pid));
  s.on('draw', () => P() && G.mini && G.mini.type === 'ring' && MINI.ring.draw(s.pid));
  s.on('hl', v => P() && G.mini && G.mini.type === 'hoeher' && MINI.hoeher.guess(s.pid, v));
  s.on('kvote', t => P() && G.mini && G.mini.type === 'klatsch' && MINI.klatsch.voteFor(s.pid, t));
  s.on('team', i => { if (P() && G.phase === 'lobby' && G.teams && Number.isInteger(i) && i >= 0 && i < G.teams) { G.players[s.pid].team = i; bc(); } });
  s.on('give', t => P() && giveTo(s.pid, t));
  s.on('answer', i => P() && answer(s.pid, i));
  s.on('estimate', v => P() && G.mini && G.mini.type === 'schaetzen' && MINI.schaetzen.guess(s.pid, v));
  s.on('tap', () => P() && G.mini && G.mini.type === 'tippen' && MINI.tippen.tap(s.pid));
  s.on('react', () => P() && G.mini && G.mini.type === 'reaktion' && MINI.reaktion.react(s.pid));
  s.on('stroke', seg => P() && G.mini && G.mini.type === 'malen' && MINI.malen.stroke(s.pid, seg));
  s.on('clear', () => P() && G.mini && G.mini.type === 'malen' && MINI.malen.clear(s.pid));
  s.on('guess', t => P() && G.mini && G.mini.type === 'malen' && MINI.malen.guess(s.pid, t, s));

  s.on('disconnect', () => {
    if (!s.pid || !G.players[s.pid]) return;
    if (HUB.roomSize('p:' + s.pid) === 0) { G.players[s.pid].on = false; bc(); }
  });
});


window.QN = { HUB, Sock, setJoinUrl: u => { JOIN_URL = u; bc(); } };
})();
