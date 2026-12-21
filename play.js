(() => {
const ROOM = new URLSearchParams(location.search).get('r');
const netbar = document.getElementById('net');
const sock = ROOM ? QNNet.connectClient(ROOM, m => { netbar.textContent = m; }) : { on() {}, emit() {} };
if (!ROOM) {
  document.getElementById('app').innerHTML = '<div class="mid"><h1>QuizNacht</h1><p class="ink">Scanne den QR-Code am Fernseher oder gib den Raumcode ein.</p><form id="rf" style="display:grid;gap:12px"><input id="rc" maxlength="5" autocomplete="off" autocapitalize="characters" placeholder="Raumcode" aria-label="Raumcode" style="text-align:center;letter-spacing:.2em;text-transform:uppercase"><button class="btn" type="submit">Weiter</button></form></div>';
  document.getElementById('rf').addEventListener('submit', e => { e.preventDefault(); const c = document.getElementById('rc').value.trim().toLowerCase(); if (c.length === 5) { const u = new URL(location.href); u.searchParams.set('r', c); location.href = u.href; } });
}
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const L = ['A', 'B', 'C', 'D'];
const SH = ['▲', '◆', '●', '■'];
const sw4 = i => `<span class="swatch ${L[i]}">${SH[i]}</span>`;
const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };

let token = get('qn_token'), me = null, S = null, lastKey = null, needName = false, err = '';
let local = {}; // Merker für die aktuelle Ansicht (eigene Antwort, Taps, Tipps …)
let secret = null;

const vib = p => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };

function join(name) {
  sock.emit('join', { token, name }, res => {
    if (res.need) { needName = true; render(true); return; }
    if (res.error) { err = res.error; needName = true; render(true); return; }
    token = res.token; me = res.pid; needName = false; err = '';
    set('qn_token', token);
    render(true);
  });
}
sock.on('connect', () => { netbar.textContent = ''; join(get('qn_name') || ''); });
sock.on('state', s => { S = s; render(); });
sock.on('secret', d => { secret = d.word; render(true); });
sock.on('kicked', () => { token = null; me = null; set('qn_token', ''); needName = true; render(true); });
sock.on('guessResult', r => {
  if (r.ok) { local.guessed = r.pts; vib([60, 40, 60]); render(true); }
  else { local.wrong = (local.wrong || []).concat(local.lastGuess || '').slice(-4); vib(40); const l = $('#gl'); if (l) l.innerHTML = local.wrong.slice().reverse().map(w => `<div>${esc(w)}</div>`).join(''); }
});
sock.on('disconnect', () => { netbar.textContent = 'Verbindung weg, verbinde neu …'; });

const myP = () => S && S.players.find(p => p.id === me);
const top = () => { const p = myP(); return `<div class="top"><div class="disp">QuizNacht</div>${p ? `<span class="me" style="--c:${p.color}"><i>${esc(p.name[0].toUpperCase())}</i>${esc(p.name)} · ${p.score}</span>${S.teams && p.team != null && S.teamDefs[p.team] ? `<span class="tm" style="--t:${S.teamDefs[p.team].c}">${esc(S.teamDefs[p.team].n)}</span>` : ''}` : ''}</div>`; };
const fmt = n => Number(n).toLocaleString('de-DE');
const sw = n => n === 1 ? '1 Schluck' : `${n} Schlücke`;
const rankOf = () => { const s = [...S.players].sort((a, b) => b.score - a.score); return s.findIndex(p => p.id === me) + 1; };

function vName() {
  return `<div class="mid"><h1>QuizNacht</h1><p>Wie heißt du?</p>
  <form id="nf" style="display:grid;gap:12px"><input id="nm" maxlength="14" autocomplete="off" placeholder="Dein Name" value="${esc(get('qn_name') || '')}" aria-label="Dein Name"><button class="btn" type="submit">Mitspielen</button></form>
  ${err ? `<p class="err">${esc(err)}</p>` : ''}</div>`;
}

function wait(title, text) { return `${top()}<div class="mid"><h2>${title}</h2><p>${text}</p></div>`; }

function vGame() {
  const p = myP(); if (!p) return wait('Einen Moment', 'Verbinde mit dem Spiel …');
  const m = S.mini;
  switch (S.phase) {
    case 'lobby': return `${top()}<div class="mid"><div class="badge" style="--c:${p.color}">${esc(p.name[0].toUpperCase())}</div><h2>Du bist dabei, ${esc(p.name)}!</h2><p>Schau auf den Fernseher. Sobald alle da sind, geht es los.</p>${S.teams ? `<p class="ink">Dein Team (antippen zum Wechseln):</p><div class="teampick">${S.teamDefs.map((t, i) => `<button data-team="${i}" style="--t:${t.c}" aria-pressed="${p.team === i}">${esc(t.n)} · ${S.players.filter(x => x.team === i).length}</button>`).join('')}</div>` : ''}</div>`;
    case 'vote': {
      const v = S.votes[me];
      return `${top()}<div class="mid" style="justify-content:flex-start"><h2>Welche Kategorie?</h2><p>Runde ${S.round} von ${S.rounds}</p><div class="vote">${S.catOpts.map((c, i) => `<button class="${L[i]}" data-vote="${i}" aria-pressed="${v === i}">${esc(c)}</button>`).join('')}</div>${v != null ? '<p>Du kannst noch umentscheiden.</p>' : ''}</div>`;
    }
    case 'catShow': return wait(esc(S.cat), S.double ? 'Finalrunde: alles zählt doppelt!' : 'Gleich kommt die erste Frage.');
    case 'question': {
      if (S.answered.includes(me)) return `${top()}<div class="mid">${local.ans != null ? `<div class="chosen ${L[local.ans]}">${SH[local.ans]}</div>` : ''}<h2>Antwort ist drin</h2><p>Warte auf die anderen …</p></div>`;
      return `${top()}<div class="qsmall">Frage und Antworten stehen auf dem Fernseher. Tippe die passende Farbe.</div><div class="ans">${[0, 1, 2, 3].map(i => `<button class="${L[i]}" data-ans="${i}" aria-label="Antwort ${L[i]}"><b>${SH[i]}</b></button>`).join('')}</div>`;
    }
    case 'reveal': {
      const r = S.results, pts = r.pts[me];
      const dr = r.drink && r.drink[me] ? `<div class="drink">Trink ${sw(r.drink[me])}!</div>` : '';
      if (pts == null) return `${top()}<div class="mid"><div class="res bad">Zu langsam!</div><p class="ink">Richtig war ${sw4(r.correct)}</p>${dr}</div>`;
      return `${top()}<div class="mid">${pts > 0 ? `<div class="res ok">Richtig!</div><h2>+${pts} Punkte</h2>` : `<div class="res bad">Leider falsch</div><p class="ink">Richtig war ${sw4(r.correct)}</p>`}${dr}</div>`;
    }
    case 'scores': return wait(`Platz ${rankOf()}`, `Du hast ${p.score} Punkte. Schau auf den Fernseher.`);
    case 'final': {
      const r = rankOf(), fd = S.finalDrink;
      return `${top()}<div class="mid"><div class="res ${r === 1 ? 'ok' : ''}">${r === 1 ? 'Gewonnen!' : `Platz ${r}`}</div><h2>${p.score} Punkte</h2>${fd && fd.ids.includes(me) ? `<div class="drink">Letzter Platz: Trink ${sw(fd.n)}!</div>` : ''}<p>Heute getrunken: ${sw(p.sips)}</p><p>Danke fürs Mitspielen! Ein neues Spiel startet am Fernseher.</p></div>`;
    }
    case 'give': {
      const g = S.give, from = S.players.find(x => x.id === g.from);
      if (g.from === me) {
        if (g.left <= 0) return wait('Verteilt!', 'Prost!');
        return `${top()}<div class="mid" style="justify-content:flex-start"><h2>Du verteilst!</h2><p>Noch <b style="color:var(--pink)">${g.left}</b> ${g.left === 1 ? 'Schluck' : 'Schlücke'}. Tippe auf eine Person, jeder Tipp ist ein Schluck.</p>
        <div class="givegrid">${S.players.filter(x => (g.targets || []).includes(x.id) && x.on).map(x => `<button data-give="${x.id}" style="--c:${x.color}">${esc(x.name)}<small>${g.alloc[x.id] ? g.alloc[x.id] + ' bekommen' : ''}</small></button>`).join('')}</div></div>`;
      }
      const mine = g.alloc[me];
      return `${top()}<div class="mid"><h2>${esc(from ? from.name : '')} verteilt ${sw(g.n)}</h2>${mine ? `<div class="drink">Du trinkst ${sw(mine)}!</div>` : `<p>${g.left > 0 ? 'Hoffentlich nicht an dich …' : 'Glück gehabt!'}</p>`}</div>`;
    }
    case 'party': {
      const pt = S.party, voted = pt.voted.includes(me);
      const head = `<p style="color:var(--pink);font-weight:800">${pt.ue18 ? 'Partyrunde · Ü18' : 'Partyrunde'}</p><h2>${pt.kind === 'eher' ? 'Wer würde eher …' : 'Ich hab noch nie …'}</h2><p class="ink" style="font-size:20px">… ${esc(pt.text)}${pt.kind === 'eher' ? '?' : '.'}</p>`;
      if (pt.step === 'result') {
        const dr = (pt.drinkers || []).includes(me);
        return `${top()}<div class="mid">${head}${dr ? `<div class="drink">Trink ${sw(pt.n)}!</div>` : '<p>Glück gehabt, diesmal nicht du.</p>'}</div>`;
      }
      if (voted) return `${top()}<div class="mid">${head}<p>Antwort abgegeben. Schau auf den Fernseher.</p></div>`;
      if (pt.kind === 'eher') return `${top()}<div class="mid" style="justify-content:flex-start">${head}<div class="givegrid">${S.players.filter(x => x.on).map(x => `<button data-party="${x.id}" style="--c:${x.color}">${x.id === me ? 'Ich' : esc(x.name)}</button>`).join('')}</div></div>`;
      return `${top()}<div class="mid" style="justify-content:flex-start">${head}<div class="yn"><button data-yn="1" style="background:var(--pink)">Hab ich schon</button><button data-yn="0" style="background:var(--mint)">Noch nie</button></div><p>Sei ehrlich! Wer es schon gemacht hat, trinkt.</p></div>`;
    }
    case 'card': {
      const c = S.card;
      const txt = esc(c.t).replace(/\{([A-Z])\}/g, (m0, k) => { const x = S.players.find(y => y.id === c.names[k]); return x ? `<b style="color:${x.color}">${x.id === me ? 'Du' : esc(x.name)}</b>` : m0; });
      const mine = Object.keys(c.names).filter(k => c.names[k] === me);
      const meIn = mine.some(k => c.t.includes('{' + k + '}'));
      return `${top()}<div class="mid"><p style="color:var(--pink);font-weight:800">Trinkkarte</p><h2>${esc(c.title)}</h2><p class="ink" style="font-size:20px">${txt}</p>${meIn ? '<div class="drink">Du bist gemeint!</div>' : ''}</div>`;
    }
    case 'mini': return vMini(m, p);
  }
  return wait('', '');
}

function vMini(m, p) {
  const t = esc(m.info.n);
  if (m.step === 'intro') return wait(`Minispiel: ${t}`, esc(m.info.d));
  if (m.step === 'result') { const lose = m.drink && m.drink.losers.includes(me); return `${top()}<div class="mid"><h2>Platz ${rankOf()}</h2><p>${p.rg ? `+${p.rg} Punkte im Minispiel. ` : ''}Schau auf den Fernseher.</p>${lose ? `<div class="drink">Letzter im Minispiel: Trink ${sw(m.drink.n)}!</div>` : ''}</div>`; }

  if (m.type === 'schaetzen') {
    if (m.step === 'input') {
      if (m.guessed.includes(me)) return wait('Tipp abgegeben', `Dein Tipp: <b style="color:var(--gold)">${esc(local.est)}</b> ${esc(m.unit)}`);
      return `${top()}<div class="mid" style="justify-content:flex-start"><p>${t} · Frage ${m.idx + 1} von 3</p><h2 style="font-size:24px">${esc(m.q)}</h2>
      <form id="ef" style="display:grid;gap:12px"><input id="est" inputmode="decimal" autocomplete="off" placeholder="Deine Schätzung${m.unit ? ' in ' + esc(m.unit) : ''}" aria-label="Schätzung"><button class="btn" type="submit">Abschicken</button></form></div>`;
    }
    const e = (m.list || []).find(x => x.id === me);
    return wait(`${fmt(m.answer)} ${esc(m.unit)}`, e ? `Du lagst ${fmt(Math.round(e.diff * 100) / 100)} daneben. ${e.pts ? `<b style="color:var(--mint)">+${e.pts} Punkte</b>` : ''}` : 'Kein Tipp abgegeben.');
  }

  if (m.type === 'tippen') {
    if (m.step === 'ready') return wait('Finger bereit!', 'Gleich erscheint der große Knopf.');
    if (m.step === 'go') return `${top()}<button class="tapbtn" id="tap">TIPP!<br><span id="tc" style="font-size:28px">${local.taps || 0}</span></button>`;
    const e = (m.list || []).find(x => x.id === me);
    return wait(e ? `${e.v} Taps` : 'Fertig', e ? `+${e.pts} Punkte` : '');
  }

  if (m.type === 'reaktion') {
    if (m.step === 'done') { const e = (m.list || []).find(x => x.id === me); return wait(e ? `${fmt(e.v)} ms` : 'Fertig', e ? `Gesamtzeit aus 3 Runden · +${e.pts} Punkte` : ''); }
    if (m.step === 'rres') { const e = m.tap[me]; return wait(e ? (e.early ? 'Frühstart!' : e.miss ? 'Verpasst!' : `${fmt(e.ms)} ms`) : '', `Runde ${m.r} von 3`); }
    const mine = m.tap[me];
    if (mine) return `${top()}<button class="react" disabled>${mine.early ? 'Frühstart!' : 'Gedrückt ✓'}</button>`;
    return `${top()}<button class="react ${m.step === 'wait' ? 'wait' : 'go'}" id="react">${m.step === 'wait' ? 'Warten …' : 'JETZT!'}</button>`;
  }

  const nm = id => { const x = S.players.find(y => y.id === id); return x ? (x.id === me ? 'Du' : esc(x.name)) : ''; };
  if (m.type === 'activity') {
    const modeN = { panto: 'Pantomime', erkl: 'Erklären', zeich: 'Zeichnen auf Papier' }[m.mode];
    const mine = m.perf === me;
    if (m.step === 'ready') return mine ? wait(`Du bist dran: ${modeN}!`, 'Gleich erscheint dein erster Begriff. Halte das Handy so, dass niemand mitliest.') : wait(`${nm(m.perf)} spielt ${modeN}`, 'Ruft laut, was gemeint ist!');
    if (m.step === 'run') {
      if (!mine) return wait(`${nm(m.perf)} spielt ${modeN}`, 'Ruft laut, was gemeint ist!');
      return `${top()}<p style="text-align:center">${modeN} · ${m.ok} erraten · ${m.skip} übersprungen</p><div class="actword">${esc(secret || '…')}</div><div class="yn" style="margin-top:14px"><button data-act="1" style="background:var(--mint)">Erraten ✓</button><button data-act="0" style="background:var(--pink)">Überspringen (1 Schluck)</button></div>`;
    }
    return `${top()}<div class="mid"><h2>${m.ok} erraten</h2><p>Letzter Begriff: ${esc(m.word || '')}</p>${mine && m.sipN ? `<div class="drink">Trink ${sw(m.sipN)}!</div>` : ''}</div>`;
  }
  if (m.type === 'wuerfel') {
    const d = m.rolls[me], face = n => '⚀⚁⚂⚃⚄⚅'[n - 1];
    if (m.step === 'roll' && !d) return `${top()}<div class="mid"><p>Würfelglück · Runde ${m.r} von 2</p><button class="bigbtn" id="rollbtn" data-roll="1">Würfeln!</button></div>`;
    const ev = m.step === 'res' ? (m.events || []).filter(e => e.ids.includes(me)).map(e => `<div class="drink">${esc(e.t)}</div>`).join('') : '';
    return `${top()}<div class="mid">${d ? `<div class="dice">${face(d[0])} ${face(d[1])}</div><h2>${d[0] + d[1]} Augen</h2>` : ''}${m.step === 'roll' ? '<p>Warte auf die anderen …</p>' : ev || '<p>Glück gehabt.</p>'}</div>`;
  }
  if (m.type === 'ring') {
    if (m.step === 'draw') return m.cur === me ? `${top()}<div class="mid"><p>Kartenkreis · Karte ${m.idx + 1} von ${m.total}</p><button class="bigbtn" data-draw="1" style="background:var(--pink);color:#fff">Karte ziehen</button></div>` : wait(`${nm(m.cur)} zieht eine Karte`, 'Schau auf den Fernseher.');
    const rule = esc(m.rule[1]).replace(/\{A\}/g, nm(m.cur));
    return `${top()}<div class="mid"><p style="color:var(--pink);font-weight:800">${esc(m.rule[0])}</p><p class="ink" style="font-size:20px">${rule}</p></div>`;
  }
  if (m.type === 'hoeher') {
    const lab = c => ({ 11: 'Bube', 12: 'Dame', 13: 'König', 14: 'Ass' }[c.v] || c.v) + ' ' + c.s;
    if (m.step === 'guess') {
      if (m.guessed.includes(me)) return wait('Tipp abgegeben', 'Schau auf den Fernseher.');
      return `${top()}<div class="mid"><p>Aktuelle Karte: <b style="color:var(--gold)">${lab(m.card)}</b></p><div class="yn"><button data-hl="h" style="background:var(--mint)">▲ Höher</button><button data-hl="t" style="background:var(--pink)">▼ Tiefer</button></div></div>`;
    }
    const wrong = (m.wrong || []).includes(me);
    return `${top()}<div class="mid"><h2>${lab(m.card)}</h2>${wrong ? `<div class="drink">Falsch! Trink ${sw(m.same ? 2 : 1)}.</div>` : '<div class="res ok">Richtig!</div>'}</div>`;
  }
  if (m.type === 'klatsch') {
    if (m.step === 'play') return `${top()}<div class="mid"><p style="color:var(--pink);font-weight:800">Gruppenspiel ohne Handy</p><h2>${esc(m.game.n)}</h2><p class="ink">${esc(m.game.t)}</p><p>${nm(m.starter)} fängt an.</p></div>`;
    if (m.step === 'vote') {
      if (m.voted.includes(me)) return wait('Stimme abgegeben', 'Schau auf den Fernseher.');
      return `${top()}<div class="mid" style="justify-content:flex-start"><h2>Wer hat verkackt?</h2><div class="givegrid">${S.players.filter(x => x.on).map(x => `<button data-kv="${x.id}" style="--c:${x.color}">${x.id === me ? 'Ich' : esc(x.name)}</button>`).join('')}</div></div>`;
    }
    return `${top()}<div class="mid"><h2>${esc(m.game.n)}</h2>${(m.losers || []).includes(me) ? `<div class="drink">Verloren! Trink ${sw(m.n)}.</div>` : '<p>Diesmal nicht du.</p>'}</div>`;
  }
  if (m.type === 'malen') {
    if (m.step === 'word') return wait(`Lösung: ${esc(m.word)}`, m.drawer === me ? `${m.guessed.length} ${m.guessed.length === 1 ? 'Person hat' : 'Leute haben'} dein Bild erraten.` : local.guessed ? `Du hattest es! +${local.guessed}` : 'Nächstes Mal!');
    if (m.drawer === me) {
      return `${top()}<div class="word">Male: ${esc(secret || '…')}</div><canvas id="cv" width="800" height="800"></canvas>
      <div class="tools">${['#1b1b2f', '#e63946', '#1d70e0', '#2a9d4a', '#f4a300', '#8e44ad'].map((c, i) => `<button data-col="${c}" style="background:${c}" aria-label="Farbe" aria-pressed="${(local.col || '#1b1b2f') === c}"></button>`).join('')}
      <button class="txt" data-w="0.008">dünn</button><button class="txt" data-w="0.02">dick</button><button class="txt" id="clr">Löschen</button></div>
      <p style="margin-top:8px">Keine Buchstaben oder Zahlen malen.</p>`;
    }
    if (local.guessed) return wait('Richtig!', `+${local.guessed} Punkte. Warte auf die anderen.`);
    return `${top()}<div class="mid" style="justify-content:flex-start"><p>${t} · Bild ${m.turn + 1} von ${m.turns}</p><h2>Was wird gemalt?</h2><p>${m.len} Buchstaben</p>
    <form id="gf" class="row2"><input id="gi" autocomplete="off" autocapitalize="off" placeholder="Dein Tipp" aria-label="Dein Tipp"><button class="btn" type="submit">Raten</button></form><div class="list" id="gl"></div></div>`;
  }
  return wait('', '');
}

function key() {
  if (needName || !me) return 'name';
  if (!S) return 'none';
  const m = S.mini;
  return [S.phase, S.round, m && m.idx, m && m.r, m && m.rolls && !!m.rolls[me], m && m.guessed && m.guessed.includes && m.guessed.includes(me), m && m.voted && m.voted.includes(me), m && m.ok, m && m.skip, S.party && S.party.text, S.party && S.party.step, S.party && S.party.voted.includes(me), S.teams, myP() && myP().team, S.teams && S.players.map(x => x.team).join(), S.card && S.card.title, S.give && S.give.left, S.give && S.give.alloc[me], S.q && S.q.id, S.qi, S.answered.includes(me), S.votes && S.votes[me], m && m.type, m && m.step, m && m.idx, m && m.r, m && m.turn, m && m.guessed && m.guessed.includes(me), m && m.tap && JSON.stringify(m.tap[me] || null), myP() && myP().name].join('|');
}

let lastGroup = null;
function group() { if (!S) return ''; const m = S.mini; return [S.phase, S.round, S.party && S.party.text, S.party && S.party.step, S.card && S.card.title, S.give && S.give.from, S.q && S.q.id, m && m.type, m && m.step, m && m.idx, m && m.r, m && m.turn].join('|'); }

function render(force) {
  const k = key();
  if (!force && k === lastKey) { const p = myP(), el = $('.me'); if (p && el) el.lastChild.textContent = `${p.name} · ${p.score}`; return; }
  const g = group();
  if (g !== lastGroup) { // neue Ansicht: Merker zurücksetzen, außer was weiterhin gilt
    const keep = { col: local.col, w: local.w };
    if (S && S.mini && S.mini.type === 'malen' && S.mini.step === 'word') keep.guessed = local.guessed;
    local = keep;
    lastGroup = g;
  }
  lastKey = k;
  $('#app').innerHTML = needName || !me ? vName() : vGame();
  bind();
}

function bind() {
  const nf = $('#nf');
  if (nf) nf.addEventListener('submit', e => { e.preventDefault(); const v = $('#nm').value.trim(); if (!v) return; set('qn_name', v); token = null; join(v); });
  const ef = $('#ef');
  if (ef) { $('#est').focus(); ef.addEventListener('submit', e => { e.preventDefault(); const v = $('#est').value.trim(); if (!v) return; local.est = v; sock.emit('estimate', v); }); }
  const gf = $('#gf');
  if (gf) gf.addEventListener('submit', e => { e.preventDefault(); const i = $('#gi'); const v = i.value.trim(); if (!v) return; local.lastGuess = v; sock.emit('guess', v); i.value = ''; i.focus(); });
  const tap = $('#tap');
  if (tap) tap.addEventListener('pointerdown', e => { e.preventDefault(); local.taps = (local.taps || 0) + 1; const tc = $('#tc'); if (tc) tc.textContent = local.taps; sock.emit('tap'); });
  const re = $('#react');
  if (re) re.addEventListener('pointerdown', e => { e.preventDefault(); sock.emit('react'); vib(30); re.disabled = true; re.textContent = re.classList.contains('wait') ? 'Frühstart!' : 'Gedrückt ✓'; });
  const cv = $('#cv');
  if (cv) setupCanvas(cv);
}

document.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.vote != null) { sock.emit('vote', +b.dataset.vote); vib(20); }
  else if (b.dataset.give) { sock.emit('give', b.dataset.give); vib(30); }
  else if (b.dataset.act != null) { sock.emit('act', b.dataset.act === '1'); vib(30); }
  else if (b.dataset.roll) { sock.emit('roll'); vib([30, 30, 30]); }
  else if (b.dataset.draw) { sock.emit('draw'); vib(40); }
  else if (b.dataset.hl) { sock.emit('hl', b.dataset.hl); vib(30); }
  else if (b.dataset.kv) { sock.emit('kvote', b.dataset.kv); vib(30); }
  else if (b.dataset.party) { sock.emit('party', b.dataset.party); vib(30); }
  else if (b.dataset.yn != null) { sock.emit('party', b.dataset.yn === '1'); vib(30); }
  else if (b.dataset.team != null) { sock.emit('team', +b.dataset.team); vib(20); }
  else if (b.dataset.ans != null) { local.ans = +b.dataset.ans; local.qid = S.q.id; sock.emit('answer', +b.dataset.ans); vib(30); }
  else if (b.dataset.col) { local.col = b.dataset.col; document.querySelectorAll('[data-col]').forEach(x => x.setAttribute('aria-pressed', x === b)); }
  else if (b.dataset.w) { local.w = +b.dataset.w; }
  else if (b.id === 'clr') { sock.emit('clear'); const c = $('#cv'); if (c) c.getContext('2d').clearRect(0, 0, c.width, c.height); }
});

function setupCanvas(cv) {
  const ctx = cv.getContext('2d');
  let pts = [], drawing = false, flushT = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))]; };
  const col = () => local.col || '#1b1b2f', wid = () => local.w || 0.012;
  function line(a, b) { ctx.strokeStyle = col(); ctx.lineWidth = wid() * cv.width; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(a[0] * cv.width, a[1] * cv.height); ctx.lineTo(b[0] * cv.width + (a === b ? .1 : 0), b[1] * cv.height); ctx.stroke(); }
  function flush() { if (pts.length) { sock.emit('stroke', { c: col(), w: wid(), p: pts.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)]) }); pts = [pts[pts.length - 1]]; } }
  cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); drawing = true; const p = pos(e); pts = [p]; line(p, p); flushT = setInterval(() => { if (pts.length > 1) flush(); }, 50); });
  cv.addEventListener('pointermove', e => { if (!drawing) return; const p = pos(e), l = pts[pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) < 0.003) return; line(l, p); pts.push(p); if (pts.length > 150) flush(); });
  const up = () => { if (!drawing) return; drawing = false; clearInterval(flushT); flush(); pts = []; };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
}
})();
