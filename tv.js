(() => {
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = ['A', 'B', 'C', 'D'];
const SH = ['▲', '◆', '●', '■'];
let S = null, off = 0, info = null, rounds = 6, lvl = 'locker', lastKey = '', lastTick = -1;

// ---------- Ton ----------
let AC = null;
function unlock() { if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} } }
function beep(f, d = 0.12, type = 'sine', v = 0.15) {
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.value = f; g.gain.value = v;
  o.connect(g); g.connect(AC.destination);
  g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + d);
  o.start(); o.stop(AC.currentTime + d);
}
const jingle = () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, .18, 'triangle'), i * 110));
document.addEventListener('pointerdown', unlock);
document.addEventListener('keydown', unlock);

// ---------- Zeichnen ----------
const cv = document.createElement('canvas');
cv.width = cv.height = 1000;
const ctx = cv.getContext('2d');
const strokes = [];
function drawSeg(s) {
  if (!s.p || s.p.length < 1) return;
  ctx.strokeStyle = s.c; ctx.lineWidth = s.w * 1000; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(s.p[0][0] * 1000, s.p[0][1] * 1000);
  if (s.p.length === 1) ctx.lineTo(s.p[0][0] * 1000 + .1, s.p[0][1] * 1000);
  for (const [x, y] of s.p.slice(1)) ctx.lineTo(x * 1000, y * 1000);
  ctx.stroke();
}
function redraw() { ctx.clearRect(0, 0, 1000, 1000); strokes.forEach(drawSeg); }

// ---------- Verbindung ----------
function makeQR(url) { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createDataURL(12, 4); }
const netbar = $('#net');
const host = QNNet.startHost(d => { info = { url: d.url, room: d.room, qr: makeQR(d.url) }; QN.setJoinUrl(d.url); netbar.textContent = ''; lastKey = ''; render(); }, m => { netbar.textContent = m; });
const sock = host.tv;
QN.HUB.add(host.tvSock);
sock.emit('tv');
sock.on('strokes', a => { strokes.length = 0; strokes.push(...a); redraw(); });
sock.on('stroke', s => { strokes.push(s); drawSeg(s); });
sock.on('state', s => {
  off = s.now - Date.now();
  const prev = S; S = s;
  if (prev && prev.phase !== 'reveal' && s.phase === 'reveal') jingle();
  if (prev && prev.phase !== s.phase && (s.phase === 'catShow' || s.phase === 'mini' || s.phase === 'card' || s.phase === 'give' || s.phase === 'party')) beep(880, .25, 'triangle');
  if (s.mini && s.mini.type === 'reaktion' && s.mini.step === 'go' && (!prev?.mini || prev.mini.step !== 'go')) beep(1200, .2, 'square', .08);
  render();
});

// ---------- Hilfen ----------
const P = id => S.players.find(p => p.id === id);
const chip = (p, extra = '') => p ? `<span class="pc ${p.on ? '' : 'off'}" style="--c:${p.color}"><i>${esc(p.name[0].toUpperCase())}</i>${esc(p.name)}${extra}</span>` : '';
const left = () => Math.max(0, S.deadline - (Date.now() + off));
const timerEl = () => `<div class="bar"><i id="tbar"></i></div>`;
const head = (title, meta = '') => `<div class="head"><div class="disp">${title}</div><div class="meta">${meta}</div><div class="timer" id="tnum"></div></div>`;
const roundMeta = () => `Runde ${S.round} von ${S.rounds}${S.double ? ' · <b style="color:var(--pink)">Doppelte Punkte</b>' : ''}`;
const sorted = () => [...S.players].sort((a, b) => b.score - a.score);
function teamRows(key) {
  return S.teamDefs.map((t, i) => { const m = S.players.filter(p => p.team === i); return { ...t, i, m, score: m.reduce((s, p) => s + p.score, 0), rg: m.reduce((s, p) => s + (p.rg || 0), 0) }; }).sort((a, b) => b.score - a.score);
}
function teamBoard(useRg) {
  const ts = teamRows(), max = Math.max(1, ...ts.map(t => t.score));
  return `<div class="board teams">${ts.map((t, i) => `<div class="row" style="--c:${t.c}"><div class="n">${i + 1}</div><div class="nm">${esc(t.n)}<small>${t.m.map(p => esc(p.name)).join(', ')}</small></div><div class="tr"><i style="width:${Math.max(2, t.score / max * 100)}%"></i></div><div class="sc">${t.score}${useRg && t.rg ? `<small>+${t.rg}</small>` : ''}</div></div>`).join('')}</div>`;
}
function board(useRg) {
  if (S.teams) return teamBoard(useRg);
  const list = sorted(), max = Math.max(1, ...list.map(p => p.score));
  return `<div class="board">${list.map((p, i) => `<div class="row" style="--c:${p.color}"><div class="n">${i + 1}</div><div class="nm">${esc(p.name)}</div><div class="tr"><i style="width:${Math.max(2, p.score / max * 100)}%"></i></div><div class="sc">${p.score}${useRg && p.rg ? `<small>+${p.rg}</small>` : ''}</div></div>`).join('')}</div>`;
}
const ranked = list => `<div class="board">${list.map((e, i) => { const p = P(e.id); return p ? `<div class="row" style="--c:${p.color}"><div class="n">${i + 1}</div><div class="nm">${esc(p.name)}</div><div class="nm" style="font-weight:600">${e.label}</div><div class="sc">+${e.pts}</div></div>` : ''; }).join('')}</div>`;
const fmt = n => Number(n).toLocaleString('de-DE');

const drinkLine = (dr, n) => { const ids = Array.isArray(dr) ? dr : Object.keys(dr || {}); if (!ids.length) return ''; const amt = n || (Array.isArray(dr) ? 2 : Object.values(dr)[0]); const all = ids.length >= S.players.filter(p => p.on).length; return `<div class="drink">${all ? 'Alle trinken' : `${ids.map(id => chip(P(id))).join(' ')} ${ids.length === 1 ? 'trinkt' : 'trinken'}`} <b>${amt === 1 ? '1 Schluck' : amt + ' Schlücke'}</b></div>`; };

// ---------- Ansichten ----------
function vGive() {
  const g = S.give, from = P(g.from);
  const al = Object.entries(g.alloc).map(([id, n]) => chip(P(id), ` <b style="color:var(--pink)">${n}</b>`)).join('');
  return `${head('Schlücke verteilen', roundMeta())}${timerEl()}<div class="center"><p style="font-size:1.6em">${chip(from)} ${esc(g.reason)}</p>
  <h1 class="big" style="color:var(--pink);font-size:4.2em">${g.n === 1 ? '1 Schluck' : g.n + ' Schlücke'} verteilen</h1>
  <p style="font-size:1.4em;color:var(--mut)">${g.left > 0 ? `Noch ${g.left} übrig · ${esc(from ? from.name : '')} wählt auf dem Handy` : g.auto ? 'Zeit um, der Zufall hat entschieden.' : 'Prost!'}</p>
  <div class="answered" style="font-size:1.5em">${al}</div></div>`;
}

function vParty() {
  const p = S.party;
  const title = p.kind === 'eher' ? 'Wer würde eher …' : 'Ich hab noch nie …';
  const text = p.kind === 'eher' ? `… ${esc(p.text)}?` : `… ${esc(p.text)}.`;
  let bottom;
  if (p.step === 'ask') {
    bottom = `<p style="font-size:1.4em;color:var(--mut)">${p.kind === 'eher' ? 'Stimmt auf dem Handy ab: Wer aus der Runde?' : 'Ehrlich sein! Auf dem Handy antworten.'}</p><div class="answered">${S.players.filter(x => x.on).map(x => p.voted.includes(x.id) ? chip(x, ' ✓') : `<span class="pc off" style="--c:${x.color}"><i>${esc(x.name[0].toUpperCase())}</i>${esc(x.name)}</span>`).join('')}</div>`;
  } else if (p.kind === 'eher') {
    const list = Object.entries(p.tally || {}).sort((a, b) => b[1] - a[1]);
    bottom = `${p.drinkers.length ? drinkLine(p.drinkers, p.n) : '<div class="drink">Niemand hat abgestimmt</div>'}<div class="answered">${list.map(([id, n]) => chip(P(id), ` <b>${n} ${n === 1 ? 'Stimme' : 'Stimmen'}</b>`)).join('')}</div>`;
  } else {
    bottom = p.drinkers.length ? `<p style="font-size:1.5em">Schon gemacht haben es:</p>${drinkLine(p.drinkers, p.n)}` : '<div class="drink">Niemand! Was für eine brave Runde.</div>';
  }
  return `${head('Partyrunde', roundMeta())}${p.step === 'ask' ? timerEl() : '<div class="bar"></div>'}<div class="center"><span class="tag">${p.ue18 ? 'Partyrunde · Ü18' : 'Partyrunde'}</span><h1 class="mtitle" style="font-size:3.4em">${title}</h1><p class="mdesc" style="font-size:2.6em;font-weight:800;line-height:1.2">${text}</p>${bottom}</div>`;
}

function vCard() {
  const c = S.card;
  const txt = esc(c.t).replace(/\{([A-Z])\}/g, (m, k) => { const p = P(c.names[k]); return p ? `<b style="color:${p.color}">${esc(p.name)}</b>` : m; });
  return `${head('Trinkkarte', roundMeta())}${timerEl()}<div class="center"><span class="tag">Trinkkarte</span><h1 class="mtitle">${esc(c.title)}</h1><p class="mdesc" style="font-size:2.1em;line-height:1.3">${txt}</p></div>`;
}

function vLobby() {
  const ps = S.players;
  return `<div class="lobby"><div><h1>QuizNacht</h1><p class="sub" style="color:var(--pink);font-weight:800;margin-bottom:0">Das Quiz-Trinkspiel</p><p class="sub">Scannt den Code mit der Handykamera und tragt euren Namen ein.</p>
  <div class="qr">${info ? `<img src="${info.qr}" alt="QR-Code zum Mitspielen">` : '<div style="display:grid;place-items:center;height:100%;color:#333;font-weight:800">Verbinde …</div>'}</div>
  <div class="url">${info ? `Raumcode <b style="font-size:1.4em;color:var(--gold)">${esc(info.room.toUpperCase())}</b><br><span style="font-size:.8em">${esc(info.url.split('?')[0])}</span>` : 'Raum wird vorbereitet …'}</div></div>
  <div><h2 style="font-size:2em">${ps.length ? `${ps.length} ${ps.length === 1 ? 'Spieler' : 'Spieler'} dabei` : 'Noch niemand da'}</h2>
  ${S.teams ? `<div class="teamcols">${S.teamDefs.map((t, ti) => `<div class="teamcol" style="--t:${t.c}"><h3>${esc(t.n)}</h3><div class="plist">${ps.filter(p => p.team === ti).map(p => chip(p, `<button data-kick="${p.id}" aria-label="entfernen">×</button>`)).join('') || '<span class="hint">noch leer</span>'}</div></div>`).join('')}</div>`
    : `<div class="plist">${ps.map(p => chip(p, `<button data-kick="${p.id}" aria-label="entfernen">×</button>`)).join('')}</div>`}
  <div class="seg"><span>Runden:</span>${[4, 6, 8].map(r => `<button data-r="${r}" aria-pressed="${rounds === r}">${r}</button>`).join('')}</div>
  <div class="seg" style="margin-top:.7em"><span>Teams:</span>${[[0, 'Jeder für sich'], [2, '2 Teams'], [3, '3 Teams']].map(([v, l]) => `<button data-teams="${v}" aria-pressed="${S.teams === v}">${l}</button>`).join('')}${S.teams ? '<button id="shuffle">Teams mischen</button>' : ''}</div>
  <div class="seg" style="margin-top:.7em"><span>Ü18:</span>${[[false, 'Aus'], [true, 'An']].map(([v, l]) => `<button data-ue="${v}" aria-pressed="${S.ue18 === v}">${l}</button>`).join('')}</div>
  <div class="seg" style="margin-top:.7em"><span>Stärke:</span>${[['locker', 'Locker'], ['party', 'Party']].map(([v, l]) => `<button data-l="${v}" aria-pressed="${lvl === v}">${l}</button>`).join('')}</div>
  <p class="hint">Falsche oder keine Antwort: 1 Schluck. Wer eine Runde oder ein Minispiel gewinnt, verteilt Schlücke per Handy, der Letzte im Minispiel trinkt. Dazwischen gibt es Trinkkarten und Partyrunden. Im Teammodus zählen die Punkte fürs Team, das letzte Team trinkt. Alkoholfrei mitspielen zählt genauso, und Wasser zwischendurch hilft.</p>
  <button class="go" id="start" ${ps.filter(p => p.on).length < 2 ? 'disabled' : ''}>Spiel starten</button>
  <p class="hint">Mindestens 2 Spieler. Taste F11 für Vollbild, Leertaste überspringt Wartezeiten.</p></div></div>`;
}

function vVote() {
  const cols = ['A', 'B', 'C'];
  return `${head('QuizNacht', roundMeta())}${timerEl()}<div class="center"><h2 class="big">Wählt eine Kategorie!</h2><p style="font-size:1.4em;color:var(--mut)">Abstimmung auf dem Handy</p>
  <div class="cats">${S.catOpts.map((c, i) => `<div class="cat ${cols[i]}"><span>${esc(c)}</span><div class="dots">${Object.entries(S.votes).filter(([, v]) => v === i).map(([id]) => { const p = P(id); return p ? `<i style="--c:${p.color}"></i>` : ''; }).join('')}</div></div>`).join('')}</div></div>`;
}

function vCat() {
  return `${head('QuizNacht', roundMeta())}<div class="center"><p style="font-size:1.6em;color:var(--mut)">Die Kategorie ist</p><h1 class="big" style="font-size:5em;color:var(--gold)">${esc(S.cat)}</h1>${S.double ? '<span class="tag">Finalrunde: doppelte Punkte</span>' : ''}</div>`;
}

function vQuestion(rev) {
  const q = S.q, r = S.results;
  const opts = q.opts.map((o, i) => {
    let cls = L[i];
    if (rev) cls += i === r.correct ? ' yes' : ' no';
    const who = rev ? Object.entries(r.picks).filter(([, v]) => v === i).map(([id]) => chip(P(id))).join('') : '';
    return `<div class="opt ${cls}"><b>${SH[i]}</b><span class="txt">${esc(o)}</span><span class="who">${who}</span></div>`;
  }).join('');
  const bottom = rev
    ? `${drinkLine(r.drink)}<div class="answered">${S.players.filter(p => r.pts[p.id] > 0).sort((a, b) => r.pts[b.id] - r.pts[a.id]).map(p => chip(p, ` <b style="color:var(--mint)">+${r.pts[p.id]}</b>`)).join('') || '<span style="color:var(--mut)">Diesmal hat es niemand gewusst.</span>'}</div>`
    : `<div class="answered">${S.players.filter(p => p.on).map(p => S.answered.includes(p.id) ? chip(p, ' ✓') : `<span class="pc off" style="--c:${p.color}"><i>${esc(p.name[0].toUpperCase())}</i>${esc(p.name)}</span>`).join('')}</div>`;
  return `${head(esc(q.cat), `${roundMeta()} · Frage ${S.qi + 1} von ${S.qn}`)}${rev ? '<div class="bar"></div>' : timerEl()}
  <div class="center" style="gap:0"><div class="qtext">${esc(q.text)}</div></div>
  <div class="opts">${opts}</div>${bottom}`;
}

function vScores() {
  return `${head('Zwischenstand', roundMeta())}<div class="center">${board(true)}</div>`;
}

function vFinal() {
  if (S.teams) {
    const ts = teamRows(), w = ts[0];
    const fd = S.finalDrink;
    return `<div class="center"><h1 class="big" style="color:var(--gold)">${ts.length > 1 && ts[0].score === ts[1].score ? 'Unentschieden!' : esc(w.n) + ' gewinnt!'}</h1>${teamBoard(false)}
    <div class="drinkstats">${fd ? drinkLine(fd.ids, fd.n).replace('class="drink"', 'class="drink" style="margin:0"') : ''}${(() => { const t = [...S.players].sort((a, b) => b.sips - a.sips)[0]; return t && t.sips ? `<div class="drink" style="margin:0;border-color:var(--gold)">Durstigste Kehle: ${chip(t)} <b>${t.sips} Schlücke</b></div>` : ''; })()}</div>
    <button class="go" id="again">Neues Spiel</button></div>`;
  }
  const s = sorted(), top = s.slice(0, 3);
  const h = [5.5, 4, 3], cols = ['var(--gold)', '#c9cde8', '#e09a5c'];
  const order = [1, 0, 2].filter(i => top[i]);
  return `<div class="center"><h1 class="big" style="color:var(--gold)">Das Siegertreppchen</h1>
  <div class="podium">${order.map(i => `<div class="pod">${chip(top[i])}<span>${top[i].score} Punkte</span><div class="blk" style="height:${h[i]}em;background:${cols[i]}">${i + 1}</div></div>`).join('')}</div>
  ${s.length > 3 ? `<div class="board">${s.slice(3).map((p, i) => `<div class="row" style="--c:${p.color}"><div class="n">${i + 4}</div><div class="nm">${esc(p.name)}</div><div></div><div class="sc">${p.score}</div></div>`).join('')}</div>` : ''}
  <div class="drinkstats">${S.finalDrink ? drinkLine(S.finalDrink.ids, S.finalDrink.n).replace('class="drink"', 'class="drink" style="margin:0"') + ' ' : ''}${(() => { const t = [...S.players].sort((a, b) => b.sips - a.sips)[0]; return t && t.sips ? `<div class="drink" style="margin:0;border-color:var(--gold)">Durstigste Kehle: ${chip(t)} <b>${t.sips} Schlücke</b></div>` : ''; })()}</div>
  <button class="go" id="again">Neues Spiel</button></div>`;
}

function vMini() {
  const m = S.mini, t = m.info.n;
  if (m.step === 'intro') return `${head('Minispiel', roundMeta())}${timerEl()}<div class="center"><span class="tag">Minispiel</span><h1 class="mtitle">${esc(t)}</h1><p class="mdesc">${esc(m.info.d)}</p><p style="color:var(--mut);font-size:1.3em">Schaut gleich auf euer Handy.</p></div>`;
  if (m.step === 'result') return `${head(esc(t), 'Ergebnis')}<div class="center"><h2 class="big">Zwischenstand</h2>${m.drink && m.drink.losers.length ? drinkLine(m.drink.losers, m.drink.n) : ''}${board(true)}</div>`;

  if (m.type === 'schaetzen') {
    if (m.step === 'input') return `${head(esc(t), `Frage ${m.idx + 1} von 3`)}${timerEl()}<div class="center"><div class="qtext">${esc(m.q)}</div><p style="font-size:1.4em;color:var(--mut)">Antwort ${m.unit ? `in ${esc(m.unit)} ` : ''}aufs Handy tippen</p><div class="answered">${S.players.filter(p => p.on).map(p => m.guessed.includes(p.id) ? chip(p, ' ✓') : `<span class="pc off" style="--c:${p.color}"><i>${esc(p.name[0].toUpperCase())}</i>${esc(p.name)}</span>`).join('')}</div></div>`;
    return `${head(esc(t), `Frage ${m.idx + 1} von 3`)}<div class="center"><div class="qtext" style="font-size:2em">${esc(m.q)}</div><h1 class="big" style="color:var(--mint);font-size:4.5em">${fmt(m.answer)} ${esc(m.unit)}</h1>${m.hint ? `<p style="color:var(--mut)">${esc(m.hint)}</p>` : ''}${ranked(m.list.map(e => ({ ...e, label: `${fmt(e.v)} ${esc(m.unit)}` })))}</div>`;
  }

  if (m.type === 'tippen') {
    const max = Math.max(60, ...Object.values(m.taps));
    const lanes = S.players.filter(p => m.taps[p.id] != null).map(p => `<div class="lane" style="--c:${p.color}"><div style="font-weight:800">${esc(p.name)}</div><div class="trk"><div class="run" style="left:calc(${Math.min(100, m.taps[p.id] / max * 100)}% - ${m.taps[p.id] / max * 2}em)">${esc(p.name[0].toUpperCase())}</div></div><div style="font-weight:800;text-align:right">${m.taps[p.id]}</div></div>`).join('');
    if (m.step === 'done') return `${head(esc(t), 'Ergebnis')}<div class="center">${ranked(m.list.map(e => ({ ...e, label: `${e.v} Taps` })))}</div>`;
    return `${head(esc(t), m.step === 'ready' ? 'Gleich geht es los' : 'Tippen, tippen, tippen!')}${timerEl()}<div class="center">${m.step === 'ready' ? '<h1 class="big" style="color:var(--gold)">Finger bereit!</h1>' : ''}<div class="lanes">${lanes}</div></div>`;
  }

  if (m.type === 'reaktion') {
    if (m.step === 'done') return `${head(esc(t), 'Ergebnis')}<div class="center">${ranked(m.list.map(e => ({ ...e, label: `${fmt(e.v)} ms gesamt` })))}</div>`;
    const cls = m.step === 'wait' ? 'wait' : m.step === 'go' ? 'go' : 'neutral';
    let inner;
    if (m.step === 'rres') {
      const list = Object.entries(m.tap).map(([id, v]) => ({ id, ...v })).sort((a, b) => a.ms - b.ms);
      inner = `<h2 class="big">Runde ${m.r}</h2><div class="board">${list.map((e, i) => { const p = P(e.id); return p ? `<div class="row" style="--c:${p.color}"><div class="n">${i + 1}</div><div class="nm">${esc(p.name)}</div><div class="nm" style="font-weight:600">${e.early ? 'Frühstart!' : e.miss ? 'Verpasst' : ''}</div><div class="sc">${e.early || e.miss ? '+1500' : fmt(e.ms)} ms</div></div>` : ''; }).join('')}</div>`;
    } else {
      inner = `<h1 class="big" style="font-size:5em">${m.step === 'wait' ? 'Warten …' : 'JETZT!'}</h1><p style="font-size:1.4em">Runde ${m.r} von 3</p><div class="answered">${Object.keys(m.tap).map(id => chip(P(id), m.tap[id].early ? ' Frühstart' : ' ✓')).join('')}</div>`;
    }
    return `${head(esc(t), `Runde ${m.r} von 3`)}<div class="flash ${cls}">${inner}</div>`;
  }

  if (m.type === 'activity') {
    const pf = P(m.perf), modeN = { panto: 'Pantomime', erkl: 'Erklären', zeich: 'Zeichnen auf Papier' }[m.mode];
    if (m.step === 'ready') return `${head(esc(t), `Durchgang ${m.turn + 1} von ${m.turns}`)}${timerEl()}<div class="center"><span class="tag">${modeN}</span><h1 class="big">${chip(pf)} ist dran!</h1><p class="mdesc">${m.mode === 'panto' ? 'Nur mit Händen und Füßen, kein Wort, kein Geräusch.' : m.mode === 'erkl' ? 'Erklären, ohne das Wort oder Teile davon zu sagen.' : 'Auf Papier zeichnen, keine Buchstaben oder Zahlen.'}</p><p style="font-size:1.4em;color:var(--mut)">${esc(pf ? pf.name : '')}, nimm dein Handy. Alle anderen raten laut!</p></div>`;
    if (m.step === 'done') return `${head(esc(t), `Durchgang ${m.turn + 1} von ${m.turns}`)}<div class="center"><h1 class="big" style="color:var(--gold)">${m.ok} erraten</h1><p class="mdesc">${chip(pf)} holt <b style="color:var(--mint)">+${m.pts} Punkte</b></p>${m.sipN ? drinkLine([m.perf], m.sipN) : ''}<p style="color:var(--mut)">${m.skip} übersprungen${m.ok < 2 ? ', weniger als 2 erraten: Strafschlücke' : ''}</p></div>`;
    return `${head(esc(t) + ' · ' + modeN, chip(pf))}${timerEl()}<div class="center"><h1 class="big" style="font-size:7em;color:var(--gold)">${m.ok}</h1><p class="mdesc">erraten · ${m.skip} übersprungen</p><p style="font-size:1.6em">Ruft laut, was ${esc(pf ? pf.name : '')} meint!</p></div>`;
  }

  if (m.type === 'wuerfel') {
    const pips = n => `<span class="die">${'⚀⚁⚂⚃⚄⚅'[n - 1]}</span>`;
    const rows = S.players.filter(p => m.rolls[p.id] || p.on).map(p => { const d = m.rolls[p.id]; return `<div class="dicerow">${chip(p)}<div>${d ? (m.step === 'res' ? pips(d[0]) + pips(d[1]) + `<b>${d[0] + d[1]}</b>` : '<span style="color:var(--mint);font-weight:800">gewürfelt ✓</span>') : '<span style="color:var(--mut)">wartet …</span>'}</div></div>`; }).join('');
    const ev = m.step === 'res' ? `<div class="events">${m.events.map(e => `<div class="drink">${e.ids.map(id => chip(P(id))).join(' ')} ${esc(e.t)}</div>`).join('')}</div>` : '';
    return `${head(esc(t), `Runde ${m.r} von 2`)}${m.step === 'roll' ? timerEl() : '<div class="bar"></div>'}<div class="center">${m.step === 'roll' ? '<h2 class="big">Würfelt auf dem Handy!</h2>' : ''}<div class="dicegrid">${rows}</div>${ev}</div>`;
  }

  if (m.type === 'ring') {
    const cp = P(m.cur);
    const red = m.card && (m.card.s === '♥' || m.card.s === '♦');
    const lab = m.card ? ({ 11: 'B', 12: 'D', 13: 'K', 14: 'A' }[m.card.v] || m.card.v) : '';
    const rule = m.rule ? esc(m.rule[1]).replace(/\{A\}/g, `<b style="color:${cp ? cp.color : '#fff'}">${esc(cp ? cp.name : '')}</b>`) : '';
    return `${head(esc(t), `Karte ${m.idx + 1} von ${m.total} · Könige: ${m.kings}/4`)}${timerEl()}<div class="ringwrap">
      <div class="bigcard ${m.card ? (red ? 'red' : '') : 'back'}">${m.card ? `<span>${lab}</span><span class="suit">${m.card.s}</span>` : '<span class="suit">?</span>'}</div>
      <div>${m.step === 'draw' ? `<h1 class="big">${chip(cp)} zieht</h1><p class="mdesc">Karte auf dem Handy ziehen!</p>` : `<span class="tag">${esc(m.rule[0])}</span><p class="mdesc" style="font-size:2.3em;line-height:1.25;margin-top:.5em">${rule}</p>`}</div></div>`;
  }

  if (m.type === 'hoeher') {
    const lab = c => ({ 11: 'B', 12: 'D', 13: 'K', 14: 'A' }[c.v] || c.v);
    const card = (c, cls = '') => `<div class="bigcard ${cls} ${c.s === '♥' || c.s === '♦' ? 'red' : ''}"><span>${lab(c)}</span><span class="suit">${c.s}</span></div>`;
    if (m.step === 'guess') return `${head(esc(t), `Karte ${m.r} von 5`)}${timerEl()}<div class="ringwrap">${card(m.card)}<div><h1 class="big">Höher oder tiefer?</h1><p class="mdesc">Tippt auf dem Handy. Ass ist die höchste Karte.</p><div class="answered" style="justify-content:flex-start">${S.players.filter(p => p.on).map(p => m.guessed.includes(p.id) ? chip(p, ' ✓') : `<span class="pc off" style="--c:${p.color}"><i>${esc(p.name[0].toUpperCase())}</i>${esc(p.name)}</span>`).join('')}</div></div></div>`;
    return `${head(esc(t), `Karte ${m.r} von 5`)}<div class="ringwrap"><div style="display:flex;gap:1em;align-items:center">${card(m.prev, 'small')}<span style="font-size:3em">→</span>${card(m.card)}</div><div><h1 class="big" style="color:var(--gold)">${m.same ? 'Gleich hoch!' : (m.card.v > m.prev.v ? 'Höher!' : 'Tiefer!')}</h1>${m.wrong.length ? drinkLine(m.wrong, m.same ? null : 1) : '<div class="drink">Alle lagen richtig!</div>'}</div></div>`;
  }

  if (m.type === 'klatsch') {
    const st = P(m.starter);
    if (m.step === 'play') return `${head(esc(t), 'Ohne Handy spielen')}${timerEl()}<div class="center"><span class="tag">Gruppenspiel</span><h1 class="mtitle">${esc(m.game.n)}</h1><p class="mdesc" style="font-size:2em;line-height:1.3">${esc(m.game.t)}</p><p style="font-size:1.5em">${chip(st)} fängt an.</p><p style="color:var(--mut);font-size:1.2em">Hat jemand verkackt? Leertaste drücken, dann wird abgestimmt.</p></div>`;
    if (m.step === 'vote') return `${head(esc(t), 'Abstimmung')}${timerEl()}<div class="center"><h1 class="big">Wer hat verkackt?</h1><p class="mdesc">Stimmt auf dem Handy ab!</p><div class="answered">${S.players.filter(p => p.on).map(p => m.voted.includes(p.id) ? chip(p, ' ✓') : `<span class="pc off" style="--c:${p.color}"><i>${esc(p.name[0].toUpperCase())}</i>${esc(p.name)}</span>`).join('')}</div></div>`;
    const list = Object.entries(m.tally || {}).sort((a, b) => b[1] - a[1]);
    return `${head(esc(t), 'Ergebnis')}<div class="center"><h1 class="big">${esc(m.game.n)}</h1>${m.losers.length ? drinkLine(m.losers, m.n) : '<div class="drink">Keine Stimmen, alle trinken trotzdem einen!</div>'}<div class="answered">${list.map(([id, n]) => chip(P(id), ` <b>${n}</b>`)).join('')}</div></div>`;
  }

  if (m.type === 'malen') {
    const d = P(m.drawer);
    const right = m.step === 'word'
      ? `<p style="font-size:1.4em;color:var(--mut)">Gesucht war</p><h1 class="big" style="color:var(--gold)">${esc(m.word)}</h1><div class="answered" style="justify-content:flex-start">${m.guessed.map(id => chip(P(id), ' ✓')).join('') || '<span style="color:var(--mut)">Niemand hat es erraten.</span>'}</div>`
      : `<p style="font-size:1.4em">${chip(d)} malt</p><div class="blanks">${'_ '.repeat(m.len).trim()}</div><p style="color:var(--mut)">${m.len} Buchstaben · Lösung aufs Handy tippen</p><div class="answered" style="justify-content:flex-start">${m.guessed.map(id => chip(P(id), ' ✓')).join('')}</div><div class="feed">${m.feed.slice().reverse().map(f => { const p = P(f.id); return `<div><b style="color:${p ? p.color : '#fff'}">${esc(p ? p.name : '?')}:</b> ${esc(f.t)}</div>`; }).join('')}</div>`;
    return `${head(esc(t), `Bild ${m.turn + 1} von ${m.turns}`)}${m.step === 'draw' ? timerEl() : '<div class="bar"></div>'}<div class="draw"><div id="cvslot"></div><div>${right}</div></div>`;
  }
  return '';
}

function key() {
  if (!S) return '';
  const m = S.mini;
  return [S.phase, S.round, S.mini && S.mini.idx, S.mini && S.mini.r, S.party && S.party.text, S.party && S.party.step, S.card && S.card.title, S.give && S.give.from, S.q && S.q.id, S.qi, m && m.type, m && m.step, m && m.idx, m && m.r, m && m.turn].join('|');
}

function render() {
  if (!S) return;
  const k = key(), app = $('#app');
  let h = '';
  switch (S.phase) {
    case 'lobby': h = vLobby(); break;
    case 'vote': h = vVote(); break;
    case 'catShow': h = vCat(); break;
    case 'question': h = vQuestion(false); break;
    case 'reveal': h = vQuestion(true); break;
    case 'scores': h = vScores(); break;
    case 'mini': h = vMini(); break;
    case 'final': h = vFinal(); break;
    case 'give': h = vGive(); break;
    case 'card': h = vCard(); break;
    case 'party': h = vParty(); break;
  }
  app.innerHTML = h;
  if (k !== lastKey) { app.classList.remove('enter'); void app.offsetWidth; app.classList.add('enter'); lastKey = k; }
  const slot = $('#cvslot');
  if (slot) slot.appendChild(cv);
  tick();
}

function tick() {
  if (S && S.deadline && S.dur) {
    const l = left(), b = $('#tbar'), n = $('#tnum');
    if (b) b.style.width = (l / S.dur * 100) + '%';
    const sec = Math.ceil(l / 1000);
    if (n) { n.textContent = b ? sec : ''; n.classList.toggle('low', sec <= 5); }
    if (b && (S.phase === 'question' || (S.mini && ['input', 'draw'].includes(S.mini.step))) && sec <= 5 && sec > 0 && sec !== lastTick) { beep(660, .07, 'square', .05); }
    lastTick = sec;
  }
}
(function loop() { tick(); requestAnimationFrame(loop); })();

// ---------- Bedienung ----------
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  if (t.dataset.r) { rounds = +t.dataset.r; render(); }
  else if (t.dataset.l) { lvl = t.dataset.l; render(); }
  else if (t.dataset.teams != null) sock.emit('tv:teams', +t.dataset.teams);
  else if (t.dataset.ue != null) sock.emit('tv:ue18', t.dataset.ue === 'true');
  else if (t.id === 'shuffle') sock.emit('tv:shuffle');
  else if (t.dataset.kick) sock.emit('tv:kick', t.dataset.kick);
  else if (t.id === 'start') { unlock(); jingle(); sock.emit('tv:start', { rounds, lvl }); }
  else if (t.id === 'again' || t.id === 'new') sock.emit('tv:new');
  else if (t.id === 'next') sock.emit('tv:next');
  else if (t.id === 'fs') { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch (err) {} }
});
document.addEventListener('keydown', e => {
  if (e.code === 'Space' || e.code === 'ArrowRight') { e.preventDefault(); if (S && S.phase === 'lobby') return; sock.emit('tv:next'); }
});
})();
