// QuizNacht Online: Verbindung zwischen Fernseher und Handys (PeerJS / WebRTC)
(() => {
const params = new URLSearchParams(location.search);
// Nur zum Testen: eigener Peer-Server, z. B. ?peerhost=localhost&peerport=9000
function peerOptions() {
  const o = { debug: 0 };
  if (params.get('peerhost')) { o.host = params.get('peerhost'); o.port = +params.get('peerport') || 9000; o.path = params.get('peerpath') || '/'; o.secure = params.get('peersecure') === '1'; }
  return o;
}
const get = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
const code = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
const PREFIX = 'quiznacht-';

// ---------- Fernseher (Host) ----------
function startHost(onReady, onStatus) {
  const { HUB, Sock } = window.QN;
  let room = get('qn_room') || code();
  let tries = 0, peer = null;

  // Der Fernseher selbst ist auch ein „Client“, aber im selben Browser
  const tvH = {};
  const tvSock = new Sock((ev, d) => queueMicrotask(() => (tvH[ev] || []).forEach(f => f(d))));
  const tv = {
    on(ev, f) { (tvH[ev] = tvH[ev] || []).push(f); },
    emit(ev, d, cb) { queueMicrotask(() => tvSock._recv(ev, [d, cb])); }
  };

  function open() {
    peer = new Peer(PREFIX + room, peerOptions());
    peer.on('open', () => {
      tries = 0;
      set('qn_room', room);
      const url = new URL('play.html', location.href);
      url.searchParams.set('r', room);
      for (const k of ['peerhost', 'peerport', 'peerpath', 'peersecure']) if (params.get(k)) url.searchParams.set(k, params.get(k));
      onReady({ room, url: url.href });
    });
    peer.on('connection', conn => {
      const s = new Sock((ev, d) => { if (conn.open) conn.send({ e: ev, d }); });
      conn.on('open', () => HUB.add(s));
      conn.on('data', m => {
        if (!m || typeof m.e !== 'string' || m.e.startsWith('tv:')) return; // Steuerbefehle nur vom Fernseher selbst
        const args = [m.d];
        if (m.ack) args.push(res => { if (conn.open) conn.send({ e: '__ack', id: m.ack, d: res }); });
        s._recv(m.e, args);
      });
      const gone = () => HUB.remove(s);
      conn.on('close', gone);
      conn.on('error', gone);
    });
    peer.on('disconnected', () => { onStatus('Verbindung zum Vermittlungsserver unterbrochen, verbinde neu …'); setTimeout(() => { try { peer.reconnect(); } catch (e) {} }, 1500); });
    peer.on('error', err => {
      if (err.type === 'unavailable-id') {
        // Raum noch vom letzten Laden belegt: kurz warten, sonst neuen Code nehmen
        tries++;
        try { peer.destroy(); } catch (e) {}
        if (tries > 3) { room = code(); tries = 0; }
        onStatus('Raum wird vorbereitet …');
        setTimeout(open, 2500);
      } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') {
        onStatus('Keine Verbindung zum Internet oder Vermittlungsserver. Neuer Versuch …');
        setTimeout(() => { try { peer.destroy(); } catch (e) {} open(); }, 4000);
      } else if (err.type === 'browser-incompatible') {
        onStatus('Dieser Browser unterstützt kein WebRTC. Bitte Chrome, Edge oder Firefox verwenden.');
      } else {
        console.warn('Peer-Fehler', err.type, err);
      }
    });
  }
  open();
  return { tv, tvSock, newRoom() { set('qn_room', ''); location.reload(); } };
}

// ---------- Handy (Client) ----------
function connectClient(room, onStatus) {
  const h = {}, acks = {};
  let ackN = 0, conn = null, peer = null, alive = false, retryT = null;
  const fire = (ev, d) => (h[ev] || []).forEach(f => f(d));

  function dial() {
    clearTimeout(retryT);
    if (!peer || peer.destroyed) return start();
    if (peer.disconnected) { try { peer.reconnect(); } catch (e) {} retryT = setTimeout(dial, 2000); return; }
    try { if (conn) conn.close(); } catch (e) {}
    conn = peer.connect(PREFIX + room, { reliable: true, serialization: 'json' });
    const myConn = conn;
    const timeout = setTimeout(() => { if (!alive && conn === myConn) { onStatus('Verbinde …'); dial(); } }, 8000);
    conn.on('open', () => { clearTimeout(timeout); alive = true; onStatus(''); fire('connect'); });
    conn.on('data', m => {
      if (!m) return;
      if (m.e === '__ack') { const cb = acks[m.id]; delete acks[m.id]; if (cb) cb(m.d); }
      else fire(m.e, m.d);
    });
    const lost = () => {
      if (conn !== myConn) return;
      if (alive) { alive = false; fire('disconnect'); }
      retryT = setTimeout(dial, 2000);
    };
    conn.on('close', lost);
    conn.on('error', lost);
  }
  function start() {
    peer = new Peer(peerOptions());
    peer.on('open', dial);
    peer.on('error', err => {
      if (err.type === 'peer-unavailable') { onStatus('Spiel nicht gefunden. Läuft die QuizNacht am Fernseher? Neuer Versuch …'); retryT = setTimeout(dial, 3000); }
      else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error' || err.type === 'socket-closed') { onStatus('Keine Internetverbindung. Neuer Versuch …'); retryT = setTimeout(() => { try { peer.destroy(); } catch (e) {} start(); }, 3000); }
      else if (err.type === 'browser-incompatible') onStatus('Dieser Browser kann nicht mitspielen. Bitte Chrome oder Safari verwenden.');
    });
    peer.on('disconnected', () => { try { peer.reconnect(); } catch (e) {} });
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !alive) dial(); });
  start();

  return {
    on(ev, f) { (h[ev] = h[ev] || []).push(f); },
    emit(ev, d, cb) {
      if (!conn || !alive) return;
      const m = { e: ev, d };
      if (cb) { m.ack = ++ackN; acks[m.ack] = cb; }
      try { conn.send(m); } catch (e) {}
    }
  };
}

window.QNNet = { startHost, connectClient };
})();
