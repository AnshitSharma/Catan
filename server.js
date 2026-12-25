// Lanternreach server: serves the game page and runs the rooms.
//
// Browsers send moves with POST /api/act and receive their own view of the game
// over a WebSocket, so nobody is ever sent another player's cards.
//
// It is a plain Node program. To play over the internet, run it anywhere and put
// any HTTPS reverse proxy or tunnel in front of it.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { act, createGame, isExtraTurn, normaliseOptions, RuleError, viewFor } from './public/engine/game.js';
import { chooseAction } from './public/engine/bot.js';
import { generateBoard, MAPS } from './public/engine/maps.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const SAVES = process.env.LANTERN_SAVES || path.join(ROOT, 'saves');
const PORT = Number(process.env.PORT) || 4780;
const HOST = process.env.HOST || '0.0.0.0';
const BOT_PACE = Number(process.env.BOT_PACE) || 1;
// Set this when friends join through a public address that differs from the one the host opens.
const PUBLIC_URL = publicAddress(process.env.PUBLIC_URL);

/** The address for invite links. "play.example.com" on its own means https. */
function publicAddress(text = '') {
  const typed = text.trim().replace(/\/+$/, '');
  if (!typed) return '';
  const full = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (URL.canParse(full)) return full;
  console.log(`  PUBLIC_URL is not a web address, so it is ignored: ${typed}`);
  return '';
}

const COLORS = ['red', 'blue', 'ivory', 'amber', 'mint', 'rose'];
const BOT_NAMES = ['Marrow', 'Tansy', 'Old Bram', 'Wick', 'Isolde', 'Fennick', 'Pell', 'Sable'];
const CODE_LENGTH = 6;
const MAX_ROOMS = 300;
const MAX_WATCHERS = 20;
const HOUR = 3600_000;
const BEAT = 25_000;
// How long a host can be gone before someone else may act as host. Phones drop off while a link is being shared, so a lobby waits longer.
const HOST_GRACE = Number(process.env.HOST_GRACE) || 60_000;
const SAVE_VERSION = 2; // version 1 used other names for the resources and pieces
const rooms = new Map();

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const need = (ok, message, status = 400) => { if (!ok) throw new HttpError(status, message); };

const newToken = () => randomBytes(18).toString('base64url');
const newSeed = () => randomInt(100000, 999999).toString();
const cleanName = (raw) => {
  const name = typeof raw === 'string' ? raw.replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 16) : '';
  need(name, 'Enter your name first.');
  return name;
};

// ---------------------------------------------------------------- rooms

/** The parts of a room that only exist while the server is running. */
const live = () => ({ streams: new Map(), watchers: new Set(), timers: new Map(), memory: {}, hostSeen: Date.now(), toldHost: null });

function newRoom() {
  if (rooms.size >= MAX_ROOMS) sweep();
  need(rooms.size < MAX_ROOMS, 'Too many games are open right now. Try again in a little while.', 503);
  let code;
  do code = Array.from({ length: CODE_LENGTH }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[randomInt(23)]).join('');
  while (rooms.has(code));
  const room = {
    code, host: null, seats: [], options: normaliseOptions(), seed: newSeed(),
    game: null, chat: [], touched: Date.now(), ...live(),
  };
  rooms.set(code, room);
  return room;
}

function addSeat(room, name, bot = false) {
  need(!room.game, 'That game has already started.');
  need(room.seats.length < 6, 'That game is full.');
  const names = new Set(room.seats.map((s) => s.name.toLowerCase()));
  let unique = name;
  for (let i = 2; names.has(unique.toLowerCase()); i++) unique = `${name} ${i}`;
  const seat = {
    token: newToken(), name: unique, bot, away: false, ready: bot,
    color: COLORS.find((c) => !room.seats.some((s) => s.color === c)),
  };
  room.seats.push(seat);
  return seat;
}

const seatOf = (room, token) => room.seats.findIndex((s) => !s.bot && s.token === token);
const online = (room, i) => (room.streams.get(room.seats[i].token)?.size || 0) > 0;

/** Whoever can use the host's buttons. If the host drops out, the next person here stands in until they return. */
function actingHost(room) {
  const i = room.seats.findIndex((s) => s.token === room.host);
  if (i < 0 || online(room, i) || Date.now() - room.hostSeen < HOST_GRACE * (room.game ? 1 : 5)) return i;
  const next = room.seats.findIndex((s, j) => !s.bot && online(room, j));
  return next < 0 ? i : next;
}

function messageFor(room, seat) {
  return {
    code: room.code,
    me: seat,
    host: actingHost(room),
    seats: room.seats.map((s, i) => ({ name: s.name, color: s.color, bot: s.bot, away: s.away, ready: s.bot || !!s.ready, online: s.bot || online(room, i) })),
    watching: room.watchers.size,
    options: room.options,
    seed: room.game || room.options.uncharted ? null : room.seed,
    preview: room.game ? null : preview(room),
    game: room.game ? viewFor(room.game, seat) : null,
    chat: room.chat,
  };
}

function preview(room) {
  const board = generateBoard(room.options, room.seed, Math.max(2, room.seats.length));
  return { ...board, tiles: board.tiles.map((t) => (t.hidden ? { hidden: true, res: null, num: 0 } : t)) };
}

function broadcast(room) {
  room.toldHost = actingHost(room);
  room.seats.forEach((s, i) => {
    const streams = room.streams.get(s.token);
    if (!streams?.size) return;
    const data = JSON.stringify(messageFor(room, i));
    for (const socket of streams) socket.send(data);
  });
  if (room.watchers.size) {
    const data = JSON.stringify(messageFor(room, null));
    for (const socket of room.watchers) socket.send(data);
  }
}

function changed(room) {
  room.touched = Date.now();
  save(room);
  broadcast(room);
  scheduleBots(room);
}

// ---------------------------------------------------------------- saving

function save(room) {
  clearTimeout(room.saveTimer);
  room.saveTimer = setTimeout(() => writeSave(room), 400);
}

function writeSave(room) {
  clearTimeout(room.saveTimer);
  room.saveTimer = null;
  const { code, host, seats, options, seed, game, chat } = room;
  const file = path.join(SAVES, `${code}.json`);
  try {
    fs.mkdirSync(SAVES, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ version: SAVE_VERSION, code, host, seats, options, seed, game, chat }));
    fs.renameSync(`${file}.tmp`, file);
  } catch (e) {
    console.error(`Could not save game ${code}: ${e.message}`);
  }
}

function loadSaves() {
  if (!fs.existsSync(SAVES)) return;
  const files = fs.readdirSync(SAVES).filter((f) => /^[A-Z]{4,6}\.json$/.test(f))
    .map((f) => ({ f, at: fs.statSync(path.join(SAVES, f)).mtimeMs }))
    .sort((a, b) => b.at - a.at).slice(0, MAX_ROOMS);
  for (const { f, at } of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(SAVES, f), 'utf8'));
      if (data.version !== SAVE_VERSION) { console.error(`Skipped a save from an older version (${f}).`); continue; }
      rooms.set(data.code, { ...data, touched: at, ...live() });
    } catch (e) {
      console.error(`Skipped a save that could not be read (${f}): ${e.message}`);
    }
  }
}

/** Being connected counts as using a game, even when nobody makes a move. The save's date carries that over a restart. */
function stillUsed(room) {
  if (rooms.get(room.code) !== room) return;
  room.touched = Date.now();
  save(room);
}

/** Close rooms nobody has come back to, so a public server does not fill up. */
function sweep(now = Date.now()) {
  for (const room of rooms.values()) {
    if (room.watchers.size || room.seats.some((s, i) => !s.bot && online(room, i))) { stillUsed(room); continue; }
    const keep = !room.game ? 3 * HOUR : room.game.phase === 'over' ? 48 * HOUR : 30 * 24 * HOUR;
    if (now - room.touched > keep) closeRoom(room);
  }
}

function closeRoom(room) {
  clearTimeout(room.saveTimer);
  room.saveTimer = null;
  for (const t of room.timers.values()) clearTimeout(t);
  for (const socket of room.watchers) socket.close(4004, 'gone');
  rooms.delete(room.code);
  fs.rmSync(path.join(SAVES, `${room.code}.json`), { force: true });
}

// ---------------------------------------------------------------- bots

const isAuto = (room, i) => room.seats[i].bot || room.seats[i].away;

/** Give every bot with something to do a moment to "think", then let it move. */
function scheduleBots(room) {
  for (const t of room.timers.values()) clearTimeout(t);
  room.timers.clear();
  const { game } = room;
  if (!game || game.phase === 'over') return;
  // Nobody is watching: pause until someone comes back.
  if (!room.seats.some((s, i) => !s.bot && online(room, i))) return;

  room.seats.forEach((_, i) => {
    if (!isAuto(room, i)) return;
    const memory = (room.memory[i] ??= {});
    let action = null;
    try { action = chooseAction(viewFor(game, i), memory); } catch (e) { console.error(`Bot could not think in ${room.code}:`, e); }
    if (!action) return;
    const pause = action.wait ? 14000
      : action.type === 'reply' ? 700 + randomInt(900)
        : action.type === 'deal' ? 1200
          : action.type === 'roll' ? 900
            : action.type === 'end' && isExtraTurn(game) ? 450
              : game.phase === 'setup' ? 800 : 1000;
    const move = action.wait ? { type: 'withdraw' } : action;
    room.timers.set(i, setTimeout(() => {
      try {
        room.game = act(room.game, i, move);
      } catch (e) {
        // One broken game must not stop the others.
        console.error(`Bot move refused in ${room.code}: ${JSON.stringify(move)}`, e instanceof RuleError ? e.message : e);
        return;
      }
      changed(room);
    }, pause * BOT_PACE));
  });
}

// ---------------------------------------------------------------- requests from players

const lobby = {
  leave(room, i) {
    need(!room.game, 'The game has started. Ask the host to let a bot play for you.');
    const [gone] = room.seats.splice(i, 1);
    for (const socket of room.streams.get(gone.token) || []) socket.close(4003, 'left');
    room.streams.delete(gone.token);
    // Chat lines point at seats by number, and the numbers just moved.
    room.chat = room.chat.map((c) => (c.p === i ? { ...c, p: null, name: gone.name } : c.p > i ? { ...c, p: c.p - 1 } : c));
    if (room.host === gone.token) room.host = room.seats.find((s) => !s.bot)?.token ?? null;
    if (!room.host) closeRoom(room);
  },
  ready(room, i, a) {
    need(!room.game, 'The game has already started.');
    room.seats[i].ready = a.ready === true;
  },
  color(room, i, a) {
    need(!room.game && COLORS.includes(a.color), 'Pick one of the colours shown.');
    need(!room.seats.some((s) => s.color === a.color), 'Someone already has that colour.');
    room.seats[i].color = a.color;
  },
  chat(room, i, a) {
    const text = typeof a.text === 'string' ? a.text.trim().slice(0, 200) : '';
    need(text, 'Type a message first.');
    room.chat.push({ n: (room.chat.at(-1)?.n ?? 0) + 1, p: i, text });
    if (room.chat.length > 60) room.chat.shift();
  },
};

const hostOnly = {
  options(room, i, a) {
    need(!room.game, 'The game has already started.');
    const next = normaliseOptions({ ...room.options, ...a.options });
    need(MAPS.some((m) => m.id === next.map), 'Unknown map.');
    // Everyone has just seen this board, so hiding part of it needs a new one.
    if (next.uncharted && !room.options.uncharted) room.seed = newSeed();
    room.options = next;
  },
  reseed(room, i, a) {
    need(!room.game, 'The game has already started.');
    const seed = a.seed === undefined ? newSeed() : String(a.seed).trim().slice(0, 24);
    need(seed, 'Enter a board code first.');
    room.seed = seed;
  },
  addBot(room) {
    const free = BOT_NAMES.filter((n) => !room.seats.some((s) => s.name === n));
    addSeat(room, free[randomInt(free.length)], true);
  },
  kick(room, i, a) {
    need(!room.game, 'The game has already started.');
    need(Number.isInteger(a.seat) && room.seats[a.seat] && a.seat !== i, 'You cannot remove that seat.');
    lobby.leave(room, a.seat);
  },
  start(room) {
    need(!room.game, 'The game has already started.');
    need(room.seats.length >= 2, 'You need at least two players. Add a bot or invite a friend.');
    room.memory = {};
    room.game = createGame({
      players: room.seats, options: room.options, seed: room.seed, luck: newToken(),
    });
  },
  away(room, i, a) {
    need(room.game && room.seats[a.seat] && !room.seats[a.seat].bot, 'That seat is not a player.');
    room.seats[a.seat].away = a.away === true;
  },
  again(room) {
    need(room.game?.phase === 'over', 'Finish this game first.');
    room.game = null;
    room.seed = newSeed();
    room.seats.forEach((s) => { s.away = false; s.ready = s.bot; });
  },
};

function findRoom(code) {
  const room = typeof code === 'string' ? rooms.get(code.trim().toUpperCase()) : null;
  need(room, 'No game with that code.', 404);
  return room;
}

const api = {
  /** What an invite link leads to, before anyone has typed a name. */
  look(body) {
    const room = findRoom(body.code);
    return {
      code: room.code,
      host: room.seats.find((s) => s.token === room.host)?.name ?? null,
      seats: room.seats.map((s) => ({ name: s.name, color: s.color, bot: s.bot })),
      map: MAPS.find((m) => m.id === room.options.map)?.name,
      started: !!room.game, over: room.game?.phase === 'over', full: room.seats.length >= 6,
    };
  },
  create(body) {
    const name = cleanName(body.name);
    const room = newRoom();
    const seat = addSeat(room, name);
    room.host = seat.token;
    save(room);
    return { code: room.code, token: seat.token };
  },
  join(body) {
    const room = findRoom(body.code);
    const seat = addSeat(room, cleanName(body.name));
    changed(room);
    return { code: room.code, token: seat.token };
  },
  check(body) {
    // Which remembered games can still be resumed?
    const list = Array.isArray(body.games) ? body.games.slice(0, 20) : [];
    return {
      games: list.flatMap((g) => {
        const room = rooms.get(g?.code);
        const i = room ? seatOf(room, g.token) : -1;
        if (i < 0) return [];
        return [{ code: room.code, token: g.token, name: room.seats[i].name, started: !!room.game, over: room.game?.phase === 'over', players: room.seats.map((s) => s.name) }];
      }),
    };
  },
  act(body) {
    const room = findRoom(body.code);
    const i = seatOf(room, body.token);
    need(i >= 0, 'You are not in this game.', 403);
    const a = body.action;
    need(a && typeof a.type === 'string', 'Unknown action.');
    if (body.game) {
      need(room.game, 'The game has not started.');
      room.seats[i].away = false;
      room.game = act(room.game, i, a);
    } else if (Object.hasOwn(lobby, a.type)) lobby[a.type](room, i, a);
    else {
      need(Object.hasOwn(hostOnly, a.type), 'Unknown action.');
      need(i === actingHost(room), 'Only the host can do that.', 403);
      hostOnly[a.type](room, i, a);
    }
    if (rooms.has(room.code)) {
      if (a.type === 'chat' && !body.game) { save(room); broadcast(room); } else changed(room);
    }
    return { ok: true };
  },
};

// ---------------------------------------------------------------- live updates

const sockets = new WebSocketServer({
  noServer: true,
  maxPayload: 2048,
  // A full view of a busy table is about 20 KB of JSON and squeezes to a tenth of that.
  perMessageDeflate: { threshold: 1024, serverNoContextTakeover: true, clientNoContextTakeover: true, concurrencyLimit: 4 },
});

/** The first message says who is listening: { code, token } for a seat or { code, watch: true }. */
function listen(socket) {
  const hello = setTimeout(() => socket.close(4000, 'no hello'), 8000);
  socket.alive = true;
  socket.on('pong', () => { socket.alive = true; });
  socket.on('error', () => socket.terminate());
  socket.once('message', (raw) => {
    clearTimeout(hello);
    let ask;
    try { ask = JSON.parse(raw.toString()); } catch { ask = null; }
    const room = typeof ask?.code === 'string' ? rooms.get(ask.code.toUpperCase()) : null;
    if (!room) { socket.close(4004, 'gone'); return; }
    try {
      if (ask.watch) watchRoom(socket, room);
      else takeSeat(socket, room, ask.token);
    } catch (e) {
      console.error(`Could not open game ${room.code}:`, e);
      socket.close(4004, 'gone');
    }
  });
  socket.on('close', () => clearTimeout(hello));
}

function watchRoom(socket, room) {
  if (room.watchers.size >= MAX_WATCHERS) { socket.close(4005, 'crowded'); return; }
  room.watchers.add(socket);
  broadcast(room);
  socket.on('close', () => {
    room.watchers.delete(socket);
    stillUsed(room);
    if (rooms.get(room.code) === room) broadcast(room);
  });
}

function takeSeat(socket, room, token) {
  const i = seatOf(room, token);
  if (i < 0) { socket.close(4003, 'no seat'); return; }
  if (!room.streams.has(token)) room.streams.set(token, new Set());
  room.streams.get(token).add(socket);
  room.seats[i].away = false;
  broadcast(room);
  scheduleBots(room);
  socket.on('close', () => {
    room.streams.get(token)?.delete(socket);
    if (token === room.host) room.hostSeen = Date.now();
    stillUsed(room);
    // A page refresh reconnects at once, so wait before telling everyone they left.
    setTimeout(() => { if (rooms.get(room.code) === room) { broadcast(room); scheduleBots(room); } }, 1500);
  });
}

// Pings find phones that vanished without saying goodbye. The visible "beat" lets the page
// notice a dead line too, and keeps proxies from closing a quiet one.
setInterval(() => {
  for (const socket of sockets.clients) {
    if (!socket.alive) { socket.terminate(); continue; }
    socket.alive = false;
    socket.ping();
    if (socket.readyState === socket.OPEN) socket.send('{"beat":1}');
  }
}, BEAT).unref();
setInterval(sweep, HOUR / 4).unref();
setInterval(() => {
  for (const room of rooms.values()) if (room.streams.size && room.toldHost !== actingHost(room)) broadcast(room);
}, Math.min(5000, HOST_GRACE)).unref();

// ---------------------------------------------------------------- fair use

const isLocal = (ip) => /^(::1$|127\.|::ffff:127\.)/.test(ip);
const isPrivate = (ip) => isLocal(ip) || /^(::ffff:)?(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|^f[cd]/i.test(ip);

/** Who is asking. A proxy on this machine or network adds the visitor's address to the end of the list. */
function visitor(req) {
  const peer = req.socket.remoteAddress || '';
  const passed = String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim();
  return passed && isPrivate(peer) ? passed : peer;
}

// Each visitor has an allowance that refills steadily. A household shares one address, so these are generous.
const LIMITS = {
  create: { burst: 12, perSecond: 1 / 30 },
  join: { burst: 20, perSecond: 1 / 4 },
  look: { burst: 30, perSecond: 1 / 2 },
  check: { burst: 30, perSecond: 1 },
  act: { burst: 80, perSecond: 25 },
  socket: { burst: 40, perSecond: 1 },
};
const spent = new Map();
const UNLIMITED = process.env.NO_LIMITS === '1'; // for tests

function allow(req, kind) {
  const limit = LIMITS[kind];
  if (!limit || UNLIMITED) return true;
  const key = `${kind} ${visitor(req)}`;
  const now = Date.now();
  const was = spent.get(key) || { left: limit.burst, at: now };
  const left = Math.min(limit.burst, was.left + ((now - was.at) / 1000) * limit.perSecond);
  // A refused request costs nothing, or someone who keeps trying would never get back in.
  const ok = left >= 1;
  spent.set(key, { left: ok ? left - 1 : left, at: now });
  return ok;
}
setInterval(() => {
  const old = Date.now() - HOUR / 2;
  for (const [key, { at }] of spent) if (at < old) spent.delete(key);
}, HOUR / 6).unref();

// ---------------------------------------------------------------- http

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};
const SAFETY = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const parts = [];
    req.on('data', (d) => {
      size += d.length;
      if (size > 20000) { reject(new HttpError(413, 'That request is too large.')); req.destroy(); } else parts.push(d);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(parts).toString('utf8'));
        if (!body || typeof body !== 'object') throw new Error();
        resolve(body);
      } catch { reject(new HttpError(400, 'That request could not be read.')); }
    });
    req.on('error', reject);
  });
}

export function lanAddresses() {
  const virtual = /vethernet|virtualbox|vmware|wsl|docker|loopback|tailscale|zerotier|hyper-v/i;
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => list
      .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.'))
      .map((a) => ({ address: a.address, virtual: virtual.test(name) })))
    .sort((a, b) => a.virtual - b.virtual)
    .map((a) => a.address);
}

/** Strangers can send anything as an address, including things that are not one. */
const addressOf = (req) => (URL.canParse(req.url, 'http://localhost') ? new URL(req.url, 'http://localhost') : null);

async function handle(req, res) {
  const url = addressOf(req);
  const json = (status, data) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', ...SAFETY });
    res.end(JSON.stringify(data));
  };
  try {
    need(url, 'Not found.', 404);
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      // Requiring JSON stops other websites from posting here through a player's browser.
      need((req.headers['content-type'] || '').startsWith('application/json'), 'Send JSON.', 415);
      const name = url.pathname.slice(5);
      need(Object.hasOwn(api, name), 'Not found.', 404);
      need(allow(req, name), 'That was a lot of requests at once. Wait a moment and try again.', 429);
      return json(200, api[name](await readBody(req)));
    }
    need(req.method === 'GET', 'Not found.', 404);
    if (url.pathname === '/api/info') {
      // Addresses on the home network are only for someone sitting at this computer.
      const here = isLocal(req.socket.remoteAddress || '') && !req.headers['x-forwarded-for'];
      return json(200, { addresses: here && HOST === '0.0.0.0' ? lanAddresses() : [], port: PORT, publicUrl: PUBLIC_URL });
    }

    const wanted = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? 'index.html' : url.pathname)));
    need(wanted.startsWith(PUBLIC + path.sep), 'Not found.', 404);
    const type = TYPES[path.extname(wanted)];
    need(type && fs.existsSync(wanted), 'Not found.', 404);
    const { mtimeMs, size } = fs.statSync(wanted);
    const etag = `"${mtimeMs.toString(36)}-${size.toString(36)}"`;
    const headers = { 'content-type': type, 'cache-control': 'no-cache', etag, ...SAFETY };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); res.end(); return undefined; }
    res.writeHead(200, headers);
    res.end(fs.readFileSync(wanted));
  } catch (e) {
    const known = e instanceof HttpError || e instanceof RuleError;
    if (!known && !(e instanceof URIError)) console.error(e);
    if (!res.headersSent) json(e.status || (known || e instanceof URIError ? 400 : 500), { error: known ? e.message : 'Something went wrong on the server.' });
  }
}

loadSaves();
sweep();
const server = http.createServer(handle);
server.on('upgrade', (req, socket, head) => {
  socket.on('error', () => socket.destroy());
  const pathname = addressOf(req)?.pathname;
  if (pathname !== '/live' || !allow(req, 'socket')) {
    socket.end(`HTTP/1.1 ${pathname === '/live' ? '429 Too Many Requests' : '404 Not Found'}\r\nConnection: close\r\n\r\n`);
    return;
  }
  sockets.handleUpgrade(req, socket, head, listen);
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\n  Lanternreach is already running, or something else is using port ${PORT}.`);
    console.error(`  Try opening http://localhost:${PORT} in your browser.\n`);
  } else console.error(e);
  process.exit(1);
});
server.listen(PORT, HOST, () => {
  console.log('\n  Lanternreach is running. Keep this window open while you play.\n');
  console.log(`  On this computer:    http://localhost:${PORT}`);
  if (HOST === '0.0.0.0') for (const a of lanAddresses().slice(0, 3)) console.log(`  Friends on your Wi-Fi: http://${a}:${PORT}`);
  if (PUBLIC_URL) console.log(`  Friends anywhere:    ${PUBLIC_URL}`);
  console.log('\n  Press Ctrl+C to stop. Games are saved and can be resumed.\n');
});

function stop() {
  for (const room of rooms.values()) if (room.saveTimer || room.watchers.size || room.seats.some((s, i) => !s.bot && online(room, i))) writeSave(room);
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGHUP', stop);
