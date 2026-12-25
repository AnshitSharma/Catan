// Talking to the server: requests go over HTTP, live updates come back over a WebSocket.

export async function post(path, body) {
  let res;
  try {
    res = await fetch(`api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error('Cannot reach the game. Check your connection and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'That did not work. Try again.');
  return data;
}

const GONE = new Set([4003, 4004, 4005]); // the server says there is nothing to come back to
const QUIET = 60_000; // the server speaks at least every 25 seconds

/** A live line to one game. It reconnects by itself until told to stop. */
export function openLine(hello, { onMessage, onOnline, onGone }) {
  let socket = null;
  let heard = Date.now();
  let tries = 0;
  let timer = null;
  let done = false;

  function connect() {
    clearTimeout(timer);
    const url = new URL('live', location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    url.hash = '';
    const mine = new WebSocket(url);
    socket = mine;
    heard = Date.now();
    mine.onopen = () => mine.send(JSON.stringify(hello));
    mine.onmessage = (e) => {
      if (mine !== socket) return;
      heard = Date.now();
      const data = JSON.parse(e.data);
      if (data.beat) return;
      tries = 0;
      onOnline(true);
      onMessage(data);
    };
    mine.onclose = (e) => {
      if (done || mine !== socket) return;
      if (GONE.has(e.code)) { stop(); onGone(e.code); return; }
      onOnline(false);
      timer = setTimeout(connect, Math.min(8000, 400 * 2 ** tries++) * (0.7 + Math.random() * 0.6));
    };
  }

  /** Look for a line that went silent. A closed one is already waiting its turn to reconnect. */
  function check(hurry = false) {
    if (done || document.hidden) return;
    const dead = (hurry && socket.readyState > WebSocket.OPEN) || Date.now() - heard > QUIET;
    if (!dead) return;
    const old = socket;
    if (hurry) tries = 0;
    connect();
    old.close();
  }
  // Phones freeze pages in the background, so reconnect the moment we are back.
  const back = () => check(true);
  const watch = setInterval(check, 5000);
  document.addEventListener('visibilitychange', back);
  window.addEventListener('online', back);

  function stop() {
    done = true;
    clearTimeout(timer);
    clearInterval(watch);
    document.removeEventListener('visibilitychange', back);
    window.removeEventListener('online', back);
    socket?.close();
  }

  connect();
  return stop;
}
