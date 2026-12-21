// Lanternreach server: serves the game page and runs the rooms. No dependencies.
//
// Browsers send moves with POST /api/act and receive their own view of the game
// over a server-sent event stream, so nobody is ever sent another player's cards.

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { act, createGame, normaliseOptions, RuleError, viewFor } from './public/engine/game.js';
import { chooseAction } from './public/engine/bot.js';
import { generateBoard, MAPS } from './public/engine/maps.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const SAVES = process.env.LANTERN_SAVES || path.join(ROOT, 'saves');
const PORT = Number(process.env.PORT) || 4780;
const HOST = process.env.HOST || '0.0.0.0';
const BOT_PACE = Number(process.env.BOT_PACE) || 1;

const COLORS = ['red', 'blue', 'ivory', 'amber', 'mint', 'rose'];
const BOT_NAMES = ['Marrow', 'Tansy', 'Old Bram', 'Wick', 'Isolde', 'Fennick', 'Pell', 'Sable'];
const MAX_ROOMS = 100;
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

function newRoom() {
  need(rooms.size < MAX_ROOMS, 'Too many games are open. Restart the server to clear old ones.', 503);
  let code;
  do code = Array.from({ length: 4 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ'[randomInt(23)]).join('');
  while (rooms.has(code));
  const room = {
    code, host: null, seats: [], options: normaliseOptions(), seed: newSeed(),
    game: null, chat: [], streams: new Map(), timers: new Map(), memory: {},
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
    token: newToken(), name: unique, bot, away: false,
    color: COLORS.find((c) => !room.seats.some((s) => s.color === c)),
  };
  room.seats.push(seat);
  return seat;
}

const seatOf = (room, token) => room.seats.findIndex((s) => !s.bot && s.token === token);
const online = (room, i) => (room.streams.get(room.seats[i].token)?.size || 0) > 0;

function messageFor(room, seat) {
  return {
    code: room.code,
    me: seat,
    host: room.seats.findIndex((s) => s.token === room.host),
    seats: room.seats.map((s, i) => ({ name: s.name, color: s.color, bot: s.bot, away: s.away, online: s.bot || online(room, i) })),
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
  room.seats.forEach((s, i) => {
    const streams = room.streams.get(s.token);
    if (!streams?.size) return;
    const data = `data: ${JSON.stringify(messageFor(room, i))}\n\n`;
    for (const res of streams) res.write(data);
  });
}

function changed(room) {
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
    fs.writeFileSync(`${file}.tmp`, JSON.stringify({ code, host, seats, options, seed, game, chat }));
    fs.renameSync(`${file}.tmp`, file);
  } catch (e) {
    console.error(`Could not save game ${code}: ${e.message}`);
  }
}

function loadSaves() {
  if (!fs.existsSync(SAVES)) return;
  const files = fs.readdirSync(SAVES).filter((f) => /^[A-Z]{4}\.json$/.test(f))
    .map((f) => ({ f, at: fs.statSync(path.join(SAVES, f)).mtimeMs }))
    .sort((a, b) => b.at - a.at).slice(0, MAX_ROOMS / 2);
  for (const { f } of files) {
    try {
      const data = JSON.parse(fs.readFileSync(path.join(SAVES, f), 'utf8'));
      rooms.set(data.code, { ...data, streams: new Map(), timers: new Map(), memory: {} });
    } catch (e) {
      console.error(`Skipped a save that could not be read (${f}): ${e.message}`);
    }
  }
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
    const action = chooseAction(viewFor(game, i), memory);
    if (!action) return;
    const pause = action.wait ? 14000
      : action.type === 'reply' ? 700 + randomInt(900)
        : action.type === 'deal' ? 1200
          : action.type === 'roll' ? 900
            : game.phase === 'setup' ? 800 : 1000;
    const move = action.wait ? { type: 'withdraw' } : action;
    room.timers.set(i, setTimeout(() => {
      try {
        room.game = act(room.game, i, move);
      } catch (e) {
        if (!(e instanceof RuleError)) throw e;
        console.error(`Bot move refused in ${room.code}: ${JSON.stringify(move)} (${e.message})`);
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
    for (const res of room.streams.get(gone.token) || []) res.end();
    room.streams.delete(gone.token);
    if (room.host === gone.token) room.host = room.seats.find((s) => !s.bot)?.token ?? null;
    if (!room.host) rooms.delete(room.code);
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
    room.seats.forEach((s) => { s.away = false; });
  },
};

function findRoom(code) {
  const room = rooms.get(String(code || '').trim().toUpperCase());
  need(room, 'No game with that code.', 404);
  return room;
}

const api = {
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
      need(room.seats[i].token === room.host, 'Only the host can do that.', 403);
      hostOnly[a.type](room, i, a);
    }
    if (rooms.has(room.code)) {
      if (a.type === 'chat' && !body.game) { save(room); broadcast(room); } else changed(room);
    }
    return { ok: true };
  },
};

function openStream(req, res, url) {
  const room = findRoom(url.searchParams.get('code'));
  const token = url.searchParams.get('token');
  const i = seatOf(room, token);
  need(i >= 0, 'You are not in this game.', 403);
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  if (!room.streams.has(token)) room.streams.set(token, new Set());
  room.streams.get(token).add(res);
  room.seats[i].away = false;
  broadcast(room);
  scheduleBots(room);
  const beat = setInterval(() => res.write(': still here\n\n'), 20000);
  req.on('close', () => {
    clearInterval(beat);
    room.streams.get(token)?.delete(res);
    // A page refresh reconnects at once, so wait before telling everyone they left.
    setTimeout(() => { if (rooms.get(room.code) === room) { broadcast(room); scheduleBots(room); } }, 1500);
  });
}

// ---------------------------------------------------------------- http

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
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

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const json = (status, data) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(data));
  };
  try {
    if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
      // Requiring JSON stops other websites from posting here through a player's browser.
      need((req.headers['content-type'] || '').startsWith('application/json'), 'Send JSON.', 415);
      const name = url.pathname.slice(5);
      need(Object.hasOwn(api, name), 'Not found.', 404);
      return json(200, api[name](await readBody(req)));
    }
    need(req.method === 'GET', 'Not found.', 404);
    if (url.pathname === '/api/events') return openStream(req, res, url);
    if (url.pathname === '/api/info') return json(200, { addresses: lanAddresses(), port: PORT });

    const wanted = path.normalize(path.join(PUBLIC, decodeURIComponent(url.pathname === '/' ? 'index.html' : url.pathname)));
    need(wanted.startsWith(PUBLIC + path.sep), 'Not found.', 404);
    const type = TYPES[path.extname(wanted)];
    need(type && fs.existsSync(wanted), 'Not found.', 404);
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-cache' });
    res.end(fs.readFileSync(wanted));
  } catch (e) {
    const known = e instanceof HttpError || e instanceof RuleError;
    if (!known && !(e instanceof URIError)) console.error(e);
    if (!res.headersSent) json(e.status || (known || e instanceof URIError ? 400 : 500), { error: known ? e.message : 'Something went wrong on the server.' });
  }
}

loadSaves();
const server = http.createServer(handle);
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
  console.log('\n  Press Ctrl+C to stop. Games are saved and can be resumed.\n');
});

function stop() {
  for (const room of rooms.values()) if (room.saveTimer) writeSave(room);
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('SIGHUP', stop);
