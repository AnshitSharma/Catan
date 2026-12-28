// Lanternreach in the browser: home, lobby and table.

import { generateBoard, MAPS, RES_NAMES, RESOURCES } from './engine/maps.js';
import { CARDS, COSTS, deckFor, describe, isExtraTurn, PIECES, supplyFor, total } from './engine/game.js';
import { strongSpots } from './engine/bot.js';
import { beam, BoardView, boardPicture, mapSilhouette, pieceArt, PLAYER_COLORS } from './board.js';
import { icon, RES_INFO } from './icons.js';
import { isMuted, play, toggleMute } from './sound.js';
import { startSea } from './sea.js';
import { $, esc, markTip, paint, refresh, seenTips, setSetting, settings, still, toast } from './dom.js';
import { openLine, post } from './net.js';
import { qrPicture } from './qr.js';
import { banner, bump, Dice, fly, lanterns, middle, rise, showcase } from './motion.js';
import { Hand } from './hand.js';
import { nextTip } from './guide.js';

const app = $('#app');
const sheetRoot = $('#sheet-root');

let session = null; // { code, token } for a seat, { code, watch: true } for a watcher
let room = null; // last message from the server
let hangUp = null; // closes the live line
let info = { addresses: [], port: location.port, publicUrl: '' };
let resumable = [];
let invite = null; // the game an invite link points at
let board = null;
let hand = null;
let dice = null;
let screen = '';

const blank = () => Object.fromEntries(RESOURCES.map((r) => [r, 0]));
const NO_MOVES = { road: [], town: [], castle: [], fog: [], victims: [], cards: [], can: {}, rates: {}, owes: 0 };
const ui = {
  mode: null, sheet: null, give: blank(), want: blank(), pick: blank(), drop: blank(), levy: null, partner: 'supply', swap: { give: null, want: null }, who: null,
  side: false, confirm: null, rolling: false, sent: null, seenChat: 0, counter: false, last: null,
  overSeen: false, rolledAt: -1e4, target: null,
};
/** Nothing chosen or open in one game may carry over into the next. */
const freshTable = () => Object.assign(ui, { mode: null, sheet: null, last: null, sent: null, drop: blank(), overSeen: false });

// ---------------------------------------------------------------- joining and leaving

const memory = {
  all() { try { return JSON.parse(localStorage.getItem('lantern.games')) || []; } catch { return []; } },
  add(s) { localStorage.setItem('lantern.games', JSON.stringify([s, ...this.all().filter((x) => x.token !== s.token)].slice(0, 12))); },
  drop(token) { localStorage.setItem('lantern.games', JSON.stringify(this.all().filter((x) => x.token !== token))); },
};

function enter(s) {
  session = s.watch ? { code: s.code, watch: true } : { code: s.code, token: s.token };
  if (session.token) memory.add(session);
  // Each browser tab keeps its own seat, so two people can share a computer in two tabs.
  sessionStorage.setItem('lantern.session', JSON.stringify(session));
  history.replaceState(null, '', `#${session.code}`);
  invite = null;
  lobbyLine = Promise.resolve();
  ui.seenChat = 0;
  connect();
}

function connect() {
  hangUp?.();
  const mine = session;
  hangUp = openLine(mine, {
    onMessage: (m) => { if (session === mine) receive(m); },
    onOnline: (on) => document.body.classList.toggle('offline', !on),
    onGone: (code) => {
      if (session !== mine) return;
      goHome({ 4003: 'You are no longer in that game.', 4005: 'Too many people are watching that game already.' }[code] || 'That game is no longer available.');
    },
  });
}

function goHome(message) {
  hangUp?.();
  hangUp = null;
  session = null;
  room = null;
  board = null;
  screen = '';
  freshTable();
  closeSheet();
  sessionStorage.removeItem('lantern.session');
  history.replaceState(null, '', location.pathname);
  document.body.classList.remove('offline', 'side-open');
  document.title = 'Lanternreach';
  if (message) toast(message);
  refreshHome();
}

async function send(action, game = true, from = session) {
  try {
    await post('act', { ...from, action, game });
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  }
}
// Lobby clicks go one at a time and in order, so a setting changed just before Start still counts.
let lobbyLine = Promise.resolve();
function lobbySend(action) {
  const from = session; // the game this click was meant for, even if it has to wait its turn
  lobbyLine = lobbyLine.then(() => send(action, false, from));
  return lobbyLine;
}

// ---------------------------------------------------------------- home

const hashCode = () => (/^#[A-Za-z]{4,6}$/.test(location.hash) ? location.hash.slice(1).toUpperCase() : '');

async function refreshHome() {
  const code = hashCode();
  invite = code ? { code, loading: true } : null;
  renderHome();
  const checking = post('check', { games: memory.all() });
  const looking = code ? post('look', { code }) : null;
  // Show the invite as soon as it is known. A seat from before is filled in when the other answer lands.
  looking?.then((found) => { if (!session && hashCode() === code) { invite = found; renderHome(); } }, () => {});
  const [games, seen] = await Promise.allSettled([checking, looking]);
  if (session || hashCode() !== code) return;
  if (games.status === 'fulfilled') resumable = games.value.games;
  else toast(games.reason.message);
  if (code) {
    invite = seen.status === 'fulfilled' ? seen.value : null;
    if (!invite) toast(seen.reason.message === 'No game with that code.' ? 'That invite has expired. Ask for a new link, or start your own game.' : seen.reason.message);
  }
  renderHome();
}

// A little settled island for the title screen.
const homeScene = (() => {
  const b = generateBoard({ map: 'hearth' }, 'lantern-9', 4);
  return boardPicture(b, {
    buildings: [[8, 'castle', 'red'], [20, 'town', 'blue'], [27, 'castle', 'amber'], [33, 'town', 'mint'], [14, 'town', 'ivory'], [41, 'town', 'rose']],
  });
})();

const inviteCard = () => {
  const old = !invite.someoneElse && resumable.find((r) => r.code === invite.code);
  if (invite.loading) return '<p class="muted">Finding your game</p>';
  const seats = `<ul class="who">${invite.seats.map((s) => `<li>${seatDot(s.color)}${esc(s.name)}</li>`).join('')}</ul>`;
  const title = `<h2 class="invited">${invite.host ? `${esc(invite.host)} invited you to play` : 'You are invited to play'}</h2>`;
  if (old) return `${title}${seats}<button class="btn gold big wide" data-act="resume" data-i="${resumable.indexOf(old)}">Continue as ${esc(old.name)}</button>${invite.started || invite.full ? '' : '<button class="btn wide" data-act="someone-else">Join as someone else</button>'}`;
  if (invite.started || invite.full) {
    return `${title}${seats}<p>${invite.started ? 'This game has already started, but you can watch it live.' : 'Every seat is taken, but you can watch.'}</p>
      <button class="btn gold big wide" data-act="watch" data-code="${invite.code}">Watch the game</button>`;
  }
  return `${title}${seats}<form data-form="accept"><label for="name">Your name</label>
    <input id="name" maxlength="16" autocomplete="nickname" placeholder="What should we call you?"><button class="btn gold big wide">Join the game</button></form>`;
};

function renderHome() {
  const typed = $('#name')?.value ?? localStorage.getItem('lantern.name') ?? '';
  const typedCode = $('#code')?.value || '';
  screen = 'home';
  app.className = 'home';
  paint(app, `
    <div class="home-scene" aria-hidden="true"><div>${homeScene}</div></div>
    <div class="home-main">
      <section class="hero"><h1>Lanternreach</h1><p>Settle the island, trade with your friends, and be the first to reach 10 points.</p></section>
      <section class="panel home-card">${invite ? `${inviteCard()}<button class="link" data-act="forget">Start or join a different game</button>` : `
        <label for="name">Your name</label>
        <input id="name" maxlength="16" autocomplete="nickname" placeholder="What should we call you?">
        <button class="btn gold big wide" data-act="create">Start a new game</button>
        <form data-form="join" class="join"><label for="code">Have a code?</label>
          <input id="code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCDEF"><button class="btn">Join</button></form>
        ${resumable.length ? `<h2>Pick up where you left off</h2><ul class="resume">${resumable.map((r, i) => `
          <li><button class="row" data-act="resume" data-i="${i}"><b>${esc(r.code)}</b><span>${r.players.map(esc).join(', ')}</span><em>${r.over ? 'Finished' : r.started ? 'In progress' : 'In lobby'}</em></button></li>`).join('')}</ul>` : ''}`}
      </section>
      <button class="link" data-act="help">How to play</button>
    </div>`);
  if ($('#name')) $('#name').value = typed;
  if ($('#code')) $('#code').value = typedCode;
}

const myName = () => {
  const name = $('#name').value.trim();
  if (!name) { $('#name').focus(); throw new Error('Enter your name first.'); }
  localStorage.setItem('lantern.name', name);
  return name;
};

// ---------------------------------------------------------------- lobby

const silhouettes = Object.fromEntries(MAPS.map((m) => [m.id, mapSilhouette(generateBoard({ map: m.id }, 'icon', 4).hexes)]));

const TWISTS = [
  ['uncharted', 'Uncharted waters', 'A third of the map starts hidden. Build beside a dark tile to reveal it and claim one of whatever is there.'],
  ['tides', 'Shifting tides', 'Every time a 7 is rolled, two number tokens change places.'],
  ['gentleFog', 'Gentle fog', 'The fog cannot settle on anyone who has 2 points or fewer.'],
  ['evenDice', 'Even dice', 'Rolls are drawn from a shuffled set of all 36 combinations, so luck evens out.'],
];

const onHost = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
function shareUrl() {
  const here = location.origin + location.pathname.replace(/\/$/, '');
  const base = info.publicUrl || (onHost() && info.addresses[0] ? `http://${info.addresses[0]}:${info.port}` : here);
  return `${base}/#${room.code}`;
}
/** Addresses that only work inside one home. */
const homeOnly = (url) => /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(new URL(url).hostname);

const seatDot = (color) => `<i class="dot" style="--p:${PLAYER_COLORS[color].main};--pd:${PLAYER_COLORS[color].dark}"></i>`;
const isWatching = () => room.me === null;

function startButton() {
  const humans = room.seats.filter((s, i) => !s.bot && i !== room.host);
  const waiting = humans.filter((s) => !s.ready);
  if (room.seats.length < 2) return '<button class="btn gold big wide" disabled>Invite a friend or add a bot to start</button>';
  return `<button class="btn ${waiting.length ? '' : 'gold'} big wide" data-act="start">Start with ${room.seats.length} players</button>
    ${waiting.length ? `<p class="waiting">Not ready yet: ${waiting.map((s) => esc(s.name)).join(', ')}</p>` : ''}`;
}

function renderLobby() {
  const host = room.me !== null && room.me === room.host;
  const me = room.seats[room.me];
  const o = room.options;
  const map = MAPS.find((m) => m.id === o.map);
  const taken = new Set(room.seats.map((s) => s.color));
  const lock = host ? '' : 'disabled';
  if (screen !== 'lobby') {
    screen = 'lobby';
    app.className = 'lobby';
    app._html = null;
    app.innerHTML = '<div class="lobby-grid"><section class="panel seats"></section><section class="stage"></section><section class="panel setup"></section></div>';
  }
  document.title = `Lobby ${room.code} · Lanternreach`;
  const url = shareUrl();

  paint($('.seats'), `
    <header class="bar"><h1>Lanternreach</h1><button class="btn small" data-act="leave">Leave</button></header>
    <div class="invite"><span>Invite friends with a link or this code</span><strong>${room.code}</strong>
      <div class="invite-buttons"><button class="btn gold" data-act="share">${icon('share')}${navigator.share ? 'Share link' : 'Copy link'}</button><button class="btn" data-act="qr">${icon('qr')}QR code</button></div>
      ${homeOnly(url) ? '<small>This link only works for people on your Wi-Fi.</small>' : ''}</div>
    <h2>Players <small>${room.seats.length} of 6</small></h2>
    <ul class="seat-list">${room.seats.map((s, i) => `<li class="${s.online ? '' : 'gone'}">${seatDot(s.color)}<b>${esc(s.name)}</b>
      <span>${s.bot ? 'Bot' : i === room.host ? 'Host' : !s.online ? 'Away' : ''}${i === room.me ? ' (you)' : ''}</span>
      ${!s.bot && i !== room.host ? `<em class="ready ${s.ready ? 'yes' : ''}">${s.ready ? `${icon('check')}Ready` : 'Not ready'}</em>` : ''}
      ${host && i !== room.me ? `<button class="icon-btn" data-act="kick" data-seat="${i}" aria-label="Remove ${esc(s.name)}">${icon('close')}</button>` : ''}</li>`).join('')}</ul>
    ${host && room.seats.length < 6 ? '<button class="btn wide" data-act="add-bot">Add a bot</button>' : ''}
    ${room.watching ? `<p class="muted">${room.watching} watching</p>` : ''}
    ${me ? `<h2>Your colour</h2>
    <div class="swatches">${Object.keys(PLAYER_COLORS).map((c) => `<button data-act="color" data-color="${c}" aria-label="${c}" ${taken.has(c) && me.color !== c ? 'disabled' : ''} class="${me.color === c ? 'on' : ''}" style="--p:${PLAYER_COLORS[c].main};--pd:${PLAYER_COLORS[c].dark}"></button>`).join('')}</div>` : ''}`);

  paint($('.stage'), `
    <div class="stage-map">${boardPicture(room.preview)}</div>
    <div class="stage-foot"><div><h2>${esc(map.name)}</h2><p>${esc(map.blurb)}</p></div>
      ${host ? `<button class="btn" data-act="reseed">${icon('shuffle')}Shuffle board</button>` : ''}</div>
    <div class="stage-go">${host ? startButton()
    : me ? `<button class="btn ${me.ready ? '' : 'gold'} big wide" data-act="ready" data-on="${me.ready ? '' : '1'}">${me.ready ? `${icon('check')}You are ready. Tap to undo` : 'I’m ready'}</button><p class="waiting">${me.ready ? `Waiting for ${esc(room.seats[room.host]?.name ?? 'the host')} to start` : 'Tell the host you are good to go'}</p>`
      : room.seats.length < 6 ? '<button class="btn gold big wide" data-act="take-seat">Take a seat</button><p class="waiting">You are watching</p>' : '<p class="waiting">You are watching. Every seat is taken.</p>'}</div>`);

  paint($('.setup'), `
    <h2>Map</h2>
    <div class="maps">${MAPS.map((m) => `<button data-act="map" data-map="${m.id}" data-key="map-${m.id}" class="${m.id === o.map ? 'on' : ''}" ${lock} title="${esc(m.blurb)}">${silhouettes[m.id]}<b>${esc(m.name)}</b><small>${m.random ? 'Random' : `${m.players} players`}</small></button>`).join('')}</div>
    <h2>Layout</h2>
    <div class="seg"><button data-act="opt" data-k="layout" data-v="balanced" class="${o.layout === 'balanced' ? 'on' : ''}" ${lock}>Balanced</button><button data-act="opt" data-k="layout" data-v="wild" class="${o.layout === 'wild' ? 'on' : ''}" ${lock}>Pure chance</button></div>
    <div class="stepper-row"><h2>Points needed to win</h2><div class="stepper"><button data-act="target" data-d="-1" data-key="t-" aria-label="Fewer" ${host && o.target > 6 ? '' : 'disabled'}>−</button><output>${o.target}</output><button data-act="target" data-d="1" data-key="t+" aria-label="More" ${host && o.target < 16 ? '' : 'disabled'}>+</button></div></div>
    <h2>Twists</h2>
    ${TWISTS.map(([k, name, text]) => `<label class="switch"><input type="checkbox" data-opt="${k}" data-key="o-${k}" ${o[k] ? 'checked' : ''} ${lock}><i></i><span><b>${name}</b><small>${text}</small></span></label>`).join('')}
    ${room.seed ? `<form class="seed" data-form="seed"><label for="seed">Board code <small>(use the same one again for the same board)</small></label><input id="seed" maxlength="24" value="${esc(room.seed)}" ${lock}>${host ? '<button class="btn small">Use</button>' : ''}</form>` : ''}`);
}

// ---------------------------------------------------------------- the table

const g = () => room.game;
const mine = () => g().players[g().me]; // undefined for someone who is only watching
const myTurn = () => g().me !== null && g().current === g().me;
const costRow = (cost) => Object.entries(cost).map(([r, n]) => icon(r).repeat(n)).join('');
const short = (cost, held) => Object.fromEntries(RESOURCES.map((r) => [r, Math.max(0, (cost[r] || 0) - held[r])]));

function renderTable(moves) {
  if (ui.mode && !g().legal.can[ui.mode]) ui.mode = null;
  if (screen !== 'table') {
    screen = 'table';
    app.className = 'table';
    app._html = null;
    app.innerHTML = `
      <section class="supply" aria-label="Your remaining pieces"></section>
      <div class="rail">
        <section class="dice-tray" tabindex="0" aria-label="Last roll and resources gathered">
          <div class="dice"></div><div class="tally-up"></div>
        </section>

        <div class="zoom-controls" role="group" aria-label="Board zoom">
          <button data-act="zoom" data-factor="0.8" aria-label="Zoom out">&minus;</button>
          <button data-act="fit" aria-label="Fit entire board">Fit</button>
          <button data-act="zoom" data-factor="1.25" aria-label="Zoom in">+</button>
        </div>
      </div>
      <section class="players" aria-label="Players"></section>
      <section class="costs" aria-label="Build costs"></section>
      <section class="centre"><div class="prompt" role="status" aria-live="polite"></div><div class="board-host"></div>
        <div class="placing"></div>
        <div class="offer"></div></section>
      <div class="coach"></div><nav class="tools" aria-label="Table tools"></nav>
      <aside class="side panel"><header><h2>Log and chat</h2><button class="icon-btn" data-act="side" aria-label="Close log">${icon('close')}</button></header>
        <ol class="log"></ol>${isWatching() ? '' : '<form data-form="chat"><label for="chat" class="sr">Message</label><input id="chat" maxlength="200" autocomplete="off" placeholder="Say something"><button class="btn small">Send</button></form>'}</aside>
      <section class="dock">${isWatching() ? '<p class="watch-note">You are watching. Cards in hand stay hidden.</p><button class="btn" data-act="home">Stop watching</button>'
    : '<div class="hand"><div class="fan"></div><div class="reach-cards"></div></div><div class="actions"></div>'}</section>`;
    board = new BoardView($('.board-host'), pickSpot);
    board.onSelect = () => { play('tap'); paintPlacing(); };
    dice = new Dice($('.dice'), $('.board-host'));
    hand = isWatching() ? null : new Hand($('.fan'), tapCard);
    if (g().seq === 0 && !still()) {
      app.classList.add('opening');
      setTimeout(() => app.classList.remove('opening'), 2200);
    }
  }
  document.body.classList.toggle('side-open', ui.side);
  app.classList.toggle('settling', g().phase === 'setup');
  app.classList.toggle('roomy', g().players.length <= 4);
  paintPlayers();
  paintPrompt();
  board.update(g());
  if (hand) hand.update(mine().hand, moves);
  paintReach();
  paintCosts();
  paintSupply();
  paintActions();
  paintTools();
  if (!ui.rolling) dice.set(g().dice ?? g().lastDice);
  paintTally();
  paintOffer();
  paintLog();
  paintTargets();
  paintSheet(); // may close a finished sheet, and a tip waits for that
  paintCoach();
  document.title = g().phase === 'over' ? 'Game over · Lanternreach' : myTurn() ? '● Your turn · Lanternreach' : 'Lanternreach';
}

// Small vector portraits remain distinct at game-table scale.
function portrait(i) {
  const [skin, hair, shirt] = [
    ['#bc7550','#291b1b','#e9ac35'], ['#885035','#201821','#aa3444'], ['#edb179','#fff1ce','#79468d'],
    ['#ffcd99','#8f432b','#336783'], ['#b37556','#392426','#357158'], ['#e7a87f','#512d32','#664476'],
  ][i];
  return `<svg class="portrait" aria-hidden="true" viewBox="0 0 80 80">
    <path d="M0 80Q2 64 32 60H48Q78 64 80 80" fill="${shirt}"/>
    <path d="M32 50V61L40 71L48 61V50" fill="${skin}" stroke="#5c301f"/>
    <path d="M21 34Q13 30 20 45L24 46Q25 56 40 61Q55 56 56 46L60 45Q67 30 59 34V23Q56 10 40 10Q22 10 21 27Z" fill="${skin}" stroke="#532e21"/>
    <path fill="${hair}" d="${['M21 39Q8 3 39 6Q70 3 58 39L54 23L46 25L48 21L29 26L26 21Z','M20 37Q14 7 39 8Q66 8 60 37L54 21Q38 24 26 20Z','M21 40Q9 23 23 14Q41 2 56 15Q69 22 59 39L54 23Q42 17 25 23Z M24 46Q40 57 56 46Q53 64 40 68Q26 64 24 46Z'][i%3]}"/>
    <path d="M26 31L35 32M45 32L54 31" stroke="${hair}" stroke-width="3" stroke-linecap="round"/>
    <path d="M26 36Q30 33 36 36Q31 40 26 36 M44 36Q50 33 54 36Q49 40 44 36" fill="white"/>
    <circle cx="32" cy="36" r="2"/><circle cx="48" cy="36" r="2"/>
    <path d="M40 36L37 44L42 45M33 49Q40 53 47 49" stroke="#53291b" stroke-width="1.6" fill="none"/>
    <path d="M27 62L39 72L32 77L19 64M53 62L41 72L48 77L61 64" fill="#ffdf85"/>
  </svg>`;
}

function paintPlayers() {
  const v = g();
  // You first, then everyone else in turn order.
  const order = v.players.map((_, i) => ((v.me ?? 0) + i) % v.players.length);
  paint($('.players'), order.map((i) => {
    const p = v.players[i];
    const seat = room.seats[i];
    const c = PLAYER_COLORS[p.color];
    const busy = v.phase === 'discard' ? v.owes[i] : v.current === i;
    const reply = v.trade?.replies[i];
    const status = seat.away ? 'Bot is playing' : !seat.online ? 'Disconnected' : isExtraTurn(v) && v.current === i ? 'Extra turn' : p.bot ? 'Bot' : i === v.me ? 'You' : '';
    const stat = (ic, n, title, best = false) => `<span title="${title}" class="${best ? 'best' : ''}">${icon(ic)}${n}</span>`;
    return `<button class="player ${busy && v.phase !== 'over' ? 'turn' : ''} ${i === v.me ? 'me' : ''}" data-act="player" data-player="${i}" style="--p:${c.main};--pd:${c.dark};--pl:${c.light}">
      <span class="who-row"><i class="crest">${portrait(i)}</i><span class="name"><b>${esc(p.name)}</b>${status ? `<em>${status}</em>` : ''}</span><span class="light" title="${p.light} of ${v.options.target} points">${p.light}<small>/${v.options.target}</small></span></span>
      <span class="stats">${stat('hand', p.handSize, 'Resource cards in hand')}${stat('cards', p.cardCount, 'Reach cards in hand')}${stat('warden', p.wardens, 'Fog Wardens played', v.wardens.p === i)}${stat('run', p.run, 'Longest road', v.longest.p === i)}</span>
      ${reply ? `<span class="bubble ${reply.answer}">${{ yes: 'Deal', no: 'No thanks', counter: 'Counter-offer' }[reply.answer]}</span>` : ''}
    </button>`;
  }).join(''));
}

/** A small picture of one of a player's own pieces. */
const pieceIcon = (kind, color, cls = '') => `<svg class="piece-icon ${cls}" viewBox="-29 -36 58 54" aria-hidden="true" style="color:${PLAYER_COLORS[color].main}">${kind === 'road' ? beam('M-20 3 20-18', color) : pieceArt(kind, color)}</svg>`;

function paintSupply() {
  const player = mine();
  if (!player) return;
  const { left, color } = player;
  const row = kind => `<div class="stock-${kind}" title="${left[kind]} of ${PIECES[kind]} ${kind}s left">
    ${Array.from({ length: PIECES[kind] }, (_, i) =>
      `<i class="${i < left[kind] ? '' : 'used'}">${kind === 'road' ? '' : pieceIcon(kind, color)}</i>`).join('')}</div>`;
  const panel = $('.supply');
  panel.style.setProperty('--p', PLAYER_COLORS[color].main);
  panel.style.setProperty('--pd', PLAYER_COLORS[color].dark);
  paint(panel, `<div class="pieces">${row('road')}${row('town')}${row('castle')}</div>
    <button class="deck" data-act="${g().legal.can.buy ? 'buy' : 'why'}" ${ui.rolling ? 'disabled' : ''} data-kind="card"
      aria-label="Reach cards, ${g().deckLeft} left"><span>?</span><b>${g().deckLeft}</b></button>`);
}

function promptText() {
  const v = g();
  const who = esc(v.players[v.current].name);
  if (v.phase === 'over') return [v.winner === v.me ? 'You lit the way. You win!' : `${esc(v.players[v.winner].name)} wins the game`, ''];
  if (v.phase === 'discard') {
    if (v.legal.owes) return ['A storm hits!', `Discard ${v.legal.owes} cards.`];
    return ['A storm hits!', `Waiting for ${Object.keys(v.owes).map((p) => esc(v.players[p].name)).join(', ')} to discard.`];
  }
  if (!myTurn()) {
    const doing = { setup: 'is settling', roll: 'is about to roll', fog: 'is moving the fog', steal: 'is choosing who to take from', crew: 'is laying roads', main: isExtraTurn(v) ? 'has an extra building turn' : 'is trading and building' }[v.phase];
    return [`${who} ${doing}`, ''];
  }
  if (v.phase === 'setup') {
    const second = v.setup.step >= v.players.length;
    return v.setup.vertex === null
      ? [`Place your ${second ? 'second' : 'first'} town`, second ? 'You start with one card from each tile it touches.' : 'Look for high-dot numbers and different terrain.']
      : [second ? 'Place your second road' : 'Place your first road', 'Pick a ring beside your new town.'];
  }
  if (v.phase === 'roll') return ['Roll the dice', v.legal.cards.length ? 'You can play a card first.' : ''];
  if (v.phase === 'fog') return ['Move the fog', 'Pick a tile to block.'];
  if (v.phase === 'steal') return ['Take a card', 'Choose who to take it from.'];
  if (v.phase === 'crew') return ['Road Crew', `Place ${v.freeRoads} free road${v.freeRoads > 1 ? 's' : ''}.`];
  if (ui.mode) return [ui.mode === 'castle' ? 'Choose a town to upgrade' : `Choose a spot for your ${ui.mode}`, 'Pick a ring, then press the green tick.'];
  if (isExtraTurn(v)) return ['Your extra building turn', 'Build or trade with the bank, then press Done.'];
  return ['Your turn', 'Trade and build, then end your turn.'];
}

function paintPrompt() {
  const [title, sub] = promptText();
  const el = $('.prompt');
  el.classList.toggle('mine', myTurn() || !!g().legal.owes);
  paint(el, `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`);
}

function paintReach() {
  if (!hand) return;
  const v = g();
  const { cards } = mine();
  const kinds = [...new Set(cards.map((c) => c.kind))];
  paint($('.reach-cards'), kinds.map((k) => {
    const n = cards.filter((c) => c.kind === k).length;
    return `<button class="reach ${k} ${v.legal.cards.includes(k) ? 'ready' : ''}" data-act="card" data-card="${k}" data-key="card-${k}" title="${esc(CARDS[k].text)}">${icon(k)}<span>${CARDS[k].name}</span>${n > 1 ? `<b>${n}</b>` : ''}</button>`;
  }).join(''));
}

/** Why a build button cannot be used right now, or '' if it can. */
function whyNot(kind, brief = false) {
  const v = g();
  const act = kind === 'card' ? 'buy' : kind;
  if (v.legal.can[act]) return '';
  if (kind === 'card' && !v.deckLeft) return 'None left';
  if (kind !== 'card' && !mine().left[kind]) return 'None left';
  const lack = short(COSTS[kind], mine().hand);
  if (total(lack)) return brief && RESOURCES.filter((r) => lack[r]).length > 1 ? `Need ${total(lack)} more` : `Need ${describe(lack)}`;
  if (v.phase === 'setup' || !myTurn()) return 'On your turn';
  if (v.phase === 'roll') return 'Roll first';
  if (v.phase !== 'main') return { fog: 'Move the fog first', steal: 'Take a card first', crew: 'Place free roads first' }[v.phase] || 'Not yet';
  return { town: brief ? 'Add a road' : 'Extend a road first', castle: 'Needs a town', road: 'No room' }[kind] || 'Not now';
}

/** The build costs card. It is also the build menu: each row shows its price, what you still need and how many are left. */
function paintCosts() {
  const v = g();
  const me = mine();
  const color = me?.color ?? 'red';
  const row = (kind, label, worth) => {
    const cost = COSTS[kind];
    const lack = short(cost, me ? me.hand : cost); // people watching just see the prices
    const why = me ? whyNot(kind) : 'You are watching';
    const price = Object.entries(cost).map(([r, n]) => `<span class="need ${lack[r] ? 'short' : ''}" data-n="${n}" data-has="${me && lack[r] ? `${n - lack[r]}/${n}` : n}" title="${RES_INFO[r].name}">${Array.from({ length: n }, (_, i) => `<i class="${i < n - lack[r] ? 'have' : ''}">${icon(r)}</i>`).join('')}</span>`).join('');
    const remaining = me ? `${me.left[kind]}/${PIECES[kind]}` : PIECES[kind];
    const left = `${kind === 'card' ? v.deckLeft : remaining} left`;
    const out = kind === 'card' ? !v.deckLeft : me && !me.left[kind];
    // Faded pictures already show what is missing, so words only appear when the reason is something else.
    const note = !me ? '' : ui.mode === kind ? 'Cancel' : !why ? (kind === 'card' ? 'Buy' : 'Build') : v.legal.can.end && !out && !total(lack) ? whyNot(kind, true) : '';
    return `<button class="build ${ui.mode === kind ? 'on' : ''} ${why ? 'off' : ''} ${out ? 'out' : ''}" data-act="${why ? 'why' : kind === 'card' ? 'buy' : 'mode'}" data-kind="${kind}" data-key="b-${kind}" ${why ? 'aria-disabled="true"' : ''} aria-label="${label}. Costs ${describe(cost)}. ${left}. ${why || 'Ready to build'}">
      ${kind === 'card' ? icon('cards', 'art') : pieceIcon(kind, color, 'art')}<span class="what"><b>${label}</b><small>${worth}</small></span><span class="left-n">${left}</span><span class="cost">${price}</span><span class="why">${note}</span></button>`;
  };
  paint($('.costs'), `<h2>Build costs</h2>${row('road', 'Road', '')}${row('town', 'Town', '1 point')}${row('castle', 'Castle', '2 points')}${row('card', 'Reach card', '')}`);
  if (ui.rolling) lockActions();
}

function paintActions() {
  if (!hand) return;
  const v = g();
  const { can } = v.legal;
  const me = mine();
  $('.dock').style.setProperty('--p', PLAYER_COLORS[me.color].main);
  if (v.phase === 'setup') { paint($('.actions'), ''); return; }
  const main = v.phase === 'over'
    ? '<button class="btn gold big main" data-act="results" data-key="main">See results</button>'
    : can.roll ? `<button class="btn gold big main glow" data-act="roll" data-key="main">${icon('dice')}Roll</button>`
      : `<button class="btn ${can.end ? 'gold' : ''} big main" data-act="end" data-key="main" ${can.end ? '' : 'disabled'}>${icon('end')}${isExtraTurn(v) && myTurn() ? 'Done' : 'End turn'}</button>`;
  const trade = can.trade && total(me.hand);
  paint($('.actions'), `<button class="btn big trade" data-act="trade" data-key="b-trade" ${trade ? '' : 'disabled'}>${icon('trade')}Trade</button>${main}`);
  if (ui.rolling) lockActions();
}
/** No moves while the dice are in the air. The next paint starts from scratch. */
function lockActions() {
  document.querySelectorAll('.actions button, .costs button, .deck').forEach((b) => { b.disabled = true; });
  for (const el of [$('.actions'), $('.costs'), $('.supply')]) if (el) el._html = null;
}

function paintTools() {
  const unread = !ui.side && (room.chat.at(-1)?.n ?? 0) > ui.seenChat;
  paint($('.tools'), `
    <button class="icon-btn" data-act="menu" aria-label="Menu" title="Menu">${icon('menu')}</button>
    <button class="icon-btn" data-act="help" aria-label="How to play" title="How to play">${icon('help')}</button>
    <button class="icon-btn ${unread ? 'unread' : ''}" data-act="side" aria-label="Log and chat" title="Log and chat">${icon('log')}</button>`);
}

/** Who gathered what from the last roll. */
function paintTally() {
  const v = g();
  const { last } = ui;
  if (!last || ui.rolling) { paint($('.tally-up'), ''); return; }
  const rows = v.players.flatMap((p, i) => (last.gains[i] ? [`<li>${seatDot(p.color)}<b>${i === v.me ? 'You' : esc(p.name)}</b>${RESOURCES.filter((r) => last.gains[i][r]).map((r) => `<span>+${last.gains[i][r]}${icon(r)}</span>`).join('')}</li>`] : []));
  paint($('.tally-up'), `<ul>${rows.join('') || `<li>${last.sum === 7 ? 'The fog moves' : 'Nobody gathers'}</li>`}</ul>`);
}

// All amounts on screen are from the seated player's perspective.
const offerKey = t => JSON.stringify([t.from, t.give, t.want]);
const canPay = cards => RESOURCES.every(r => mine().hand[r] >= cards[r]);
const tradeArt = r => `<span class="resource-face ${r}">${icon(r)}<b>${RES_INFO[r].name}</b></span>`;
const tradeButton = (act, label, glyph, tone, enabled = true, attrs = '') =>
  `<button class="trade-action ${tone}" data-act="${act}" aria-label="${label}" title="${label}" ${attrs} ${enabled ? '' : 'disabled'}>${icon(glyph)}<span>${label}</span></button>`;

function tradeAmounts(get, pay) {
  const amounts = (bundle, sign, cls) => RESOURCES.filter(r => bundle[r]).map(r =>
    `<span class="amount ${cls}"><strong>${sign}${bundle[r]}</strong>${tradeArt(r)}</span>`).join('');
  return `<div class="trade-amounts">${amounts(get, '+', 'gain')}${amounts(pay, '−', 'loss')}</div>`;
}

function paintOffer() {
  const v = g();
  const t = v.trade;
  const el = $('.offer');
  if (!t || v.me === null || t.replies[v.me]) { paint(el, ''); return; }
  const deal = offerKey(t);
  const show = el._deal === deal && el.firstChild ? refresh : paint;
  el._deal = deal;
  if (t.from === v.me) {
    const responses = v.players.map((p, i) => {
      if (i === v.me) return '';
      const reply = t.replies[i];
      const counter = reply?.answer === 'counter';
      const willing = counter || reply?.answer === 'yes';
      const status = !reply ? 'Waiting' : counter ? 'Counteroffer' : willing ? 'Accepted' : 'Declined';
      return `<li><div>${seatDot(p.color)}<b>${esc(p.name)}</b><small>${status}</small></div>
        ${counter ? tradeAmounts(reply.want, reply.give) : ''}
        ${willing ? tradeButton('deal', 'Trade', 'check', 'accept', canPay(reply.give), `data-with="${i}"`) : ''}</li>`;
    }).join('');
    show(el, `<div class="offer-card outgoing"><h3>Your offer</h3>${tradeAmounts(t.want, t.give)}
      <ul>${responses}</ul><button class="btn small" data-act="withdraw">Withdraw offer</button></div>`);
    return;
  }
  const enough = canPay(t.want);
  show(el, `<div class="offer-card incoming">
    <h3>Offer from <b>${esc(v.players[t.from].name)}</b> ${icon('trade')}</h3>
    ${tradeAmounts(t.give, t.want)}
    ${enough ? '' : '<small>You don’t have all the requested cards.</small>'}
    <div class="trade-buttons">
      ${tradeButton('reply-no', 'Decline', 'close', 'reject')}
      ${tradeButton('reply-counter', 'Counter', 'trade', 'amend', total(mine().hand) > 0)}
      ${tradeButton('reply-yes', 'Accept', 'check', 'accept', enough)}
    </div></div>`);
}

function paintLog() {
  const v = g();
  const el = $('.log');
  const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  if (ui.side) ui.seenChat = room.chat.at(-1)?.n ?? 0;
  const chat = room.chat.slice(-30).map((c) => `<li class="chat"><b style="color:${PLAYER_COLORS[room.seats[c.p]?.color ?? 'ivory'].light}">${esc(room.seats[c.p]?.name ?? c.name ?? 'Someone')}</b> ${esc(c.text)}</li>`).join('');
  paint(el, v.log.slice(-60).map((l) => `<li ${l.p === null ? 'class="note"' : `style="--p:${PLAYER_COLORS[v.players[l.p].color].main}"`}>${esc(l.text)}</li>`).join('') + (chat ? `<li class="chat-head">Chat</li>${chat}` : ''));
  if (atEnd || !el._seen) { el.scrollTop = el.scrollHeight; el._seen = true; }
}

function paintTargets() {
  const v = g();
  const { legal } = v;
  if (v.me === null) return;
  let kind = null;
  if (myTurn() && !ui.rolling) {
    if (v.phase === 'setup') kind = v.setup.vertex === null ? 'town' : 'road';
    else if (v.phase === 'crew') kind = 'road';
    else if (v.phase === 'fog') kind = 'fog';
    else if (v.phase === 'main') kind = ui.mode;
  }
  const stars = kind === 'town' && settings.tips ? strongSpots(v) : [];
  ui.target = kind;
  board.setTargets(kind, kind ? legal[kind] : [], mine().color, stars);
  paintPlacing();
}

const dots = (num) => 6 - Math.abs(7 - num);
const NAMES = { road: 'road', town: 'town', castle: 'castle', fog: 'fog' };

/** What choosing this spot would mean, so nobody has to work it out from the board. */
function spotFacts(kind, id) {
  const v = g();
  const { topo } = board;
  if (kind === 'fog') {
    const t = v.board.tiles[id];
    const hit = [...new Set(topo.tiles[id].verts.map((x) => v.buildings[x]?.p).filter((p) => p !== undefined && p !== v.me))];
    const own = topo.tiles[id].verts.some((x) => v.buildings[x]?.p === v.me);
    return `<b>${t.num ? `Stops this ${t.num}${icon(t.res)}` : 'Stops nothing here'}</b><small>${hit.length ? `Take a card from ${hit.map((p) => esc(v.players[p].name)).join(' or ')}` : 'Nobody to take a card from'}${own ? '. It blocks you too' : ''}</small>`;
  }
  if (kind === 'road') {
    const e = topo.edges[id];
    const open = [e.a, e.b].some((x) => !v.buildings[x] && !topo.verts[x].adj.some((y) => v.buildings[y]));
    return `<b>${e.ferry ? 'Ferry crossing' : 'Road here'}</b><small>${open ? 'It reaches a spot where a town can go' : 'It leads on towards the next corner'}</small>`;
  }
  const lands = topo.verts[id].tiles.map((t) => v.board.tiles[t]).filter((t) => t.num && !t.hidden);
  const port = v.board.ports.find(({ edge }) => [topo.edges[edge].a, topo.edges[edge].b].includes(id));
  const share = lands.reduce((n, t) => n + dots(t.num), 0);
  return `<b class="earns">${lands.map((t) => `<i class="yield ${t.num === 6 || t.num === 8 ? 'hot' : ''}">${t.num}${icon(t.res)}</i>`).join('') || 'No resources here'}</b>
    <small>${kind === 'castle' ? 'Pays 2 cards each time instead of 1' : `${share} dot${share === 1 ? '' : 's'}: ${share >= 11 ? 'a great spot' : share >= 8 ? 'a good spot' : share >= 5 ? 'an average spot' : 'a weak spot'}`}${port ? `. ${port.type === 'any' ? 'Any 3' : `2 ${RES_NAMES[port.type]}`} for 1 harbour` : ''}</small>`;
}

/** The bar that confirms a spot: a cross to go back, what the spot does, and a tick to build. */
function paintPlacing() {
  const el = $('.placing');
  if (!el) return;
  const kind = ui.target;
  const id = board.selected ?? null;
  app.classList.toggle('picking', !!kind);
  if (!kind || (id === null && !ui.mode)) { paint(el, ''); return; }
  const cost = g().phase === 'main' && COSTS[kind] ? `<span class="pays"><small>Cost</small>${costRow(COSTS[kind])}</span>` : '';
  refresh(el, `<button class="round no" data-act="unplace" data-key="no" aria-label="${id === null ? 'Cancel building' : 'Choose another spot'}">${icon('close')}</button>
    <div class="facts-line">${id === null ? `<b>Pick a ring</b><small>Every ring is a place your ${NAMES[kind]} can go</small>` : spotFacts(kind, id)}</div>${cost}
    ${id === null ? '' : `<button class="round yes" data-act="place" data-key="yes" aria-label="${kind === 'fog' ? 'Move the fog here' : `Build the ${NAMES[kind]} here`}">${icon('check')}</button>`}`);
}

function paintCoach() {
  const v = g();
  const tip = v.me !== null && settings.tips && !ui.rolling && !ui.sheet && !ui.mode ? nextTip(v, seenTips) : null;
  paint($('.coach'), tip ? `<div class="panel tip" role="note"><span class="tip-mark">${icon('light')}</span><div><h3>${tip.title}</h3><p>${tip.text}</p>
    <div class="buttons"><button class="btn small gold" data-act="tip-done" data-tip="${tip.id}">Got it</button><button class="link" data-act="tips-off">Turn off tips</button></div></div></div>` : '');
}

async function pickSpot(kind, id) {
  // One move per position: a double click must not build twice.
  const { seq } = g();
  if (ui.sent === seq) return;
  ui.sent = seq;
  ui.mode = null;
  if (!await send({ type: kind, at: id })) ui.sent = null;
}

/** Tapping a card in your hand starts a trade with it. */
function tapCard(res) {
  if (!g().legal.can.trade) { toast(myTurn() ? 'You can trade after you roll.' : 'You can trade on your turn.'); return; }
  openTrade(res);
}

const canSwap = (res) => mine().hand[res] >= g().legal.rates[res];

/** Normal turns start with players. Extra building turns only allow the bank. */
function openTrade(res = null) {
  const supply = !g().legal.can.offer;
  openSheet('trade', {
    counter: false, mode: null, partner: supply ? 'supply' : 'players', want: blank(),
    give: { ...blank(), ...(res && { [res]: 1 }) }, swap: { give: res, want: null },
  });
  renderTable();
}

// ---------------------------------------------------------------- sheets (dialogs)

function openSheet(name, extra = {}) {
  if (!ui.sheet) ui.back = document.activeElement?.dataset?.key ?? null;
  Object.assign(ui, { sheet: name, pick: blank(), levy: null, ...extra });
  if (name === 'over') ui.overSeen = true;
  sheetRoot._name = null; // a window that has just been opened makes its entrance
  paintSheet();
  if (g && room?.game && screen === 'table') paintCoach();
  sheetRoot.querySelector('.sheet button:not(:disabled), .sheet input')?.focus({ preventScroll: true });
}
function closeSheet() {
  ui.sheet = null;
  paint(sheetRoot, '');
  app.inert = false;
  if (ui.back) app.querySelector(`[data-key="${CSS.escape(ui.back)}"]`)?.focus({ preventScroll: true });
  ui.back = null;
  if (room?.game && screen === 'table') paintCoach();
}

/** A resource you tap to add, with a small button to take one back. */
const tile = (group, r, value, max, note) => `<div class="tile ${r} ${value ? 'on' : ''}">
  <button class="tile-add" data-act="step" data-group="${group}" data-res="${r}" data-d="1" data-key="${group}-${r}+" aria-label="Add one ${RES_NAMES[r]}, ${value} chosen" ${value < max ? '' : 'disabled'}>${icon(r)}<b>${RES_INFO[r].name}</b><small>${note}</small></button>
  ${value ? `<output>${value}</output><button class="tile-less" data-act="step" data-group="${group}" data-res="${r}" data-d="-1" data-key="${group}-${r}-" aria-label="One less ${RES_NAMES[r]}">−</button>` : ''}</div>`;

/** A resource you either choose or don't. `data` says what a tap does. */
const choice = (r, on, off, note, data, count = '') => `<div class="tile ${r} ${on ? 'on' : ''}">
  <button class="tile-add" ${data} data-res="${r}" aria-pressed="${on}" ${off ? 'disabled' : ''}>${icon(r)}<b>${RES_INFO[r].name}</b><small>${note}</small></button>${on && count ? `<output>${count}</output>` : ''}</div>`;

const sheet = (title, body, { close = true, cls = '' } = {}) => `<div class="veil ${cls}" ${close ? 'data-act="veil"' : ''}><div class="panel sheet" role="dialog" aria-modal="true" aria-label="${title}">
  <header><h2>${title}</h2>${close ? `<button class="icon-btn" data-act="close" aria-label="Close" data-key="close">${icon('close')}</button>` : ''}</header>${body}</div></div>`;

/** What is picked for a trade with the supply, leaving out anything that is no longer possible. */
function supplySwap() {
  const { give, want } = ui.swap;
  return { give: give && canSwap(give) ? give : null, want: want && want !== give && g().bank[want] ? want : null };
}

function tradeParty(index, bank) {
  if (index == null) return `<span class="party"><i>${icon(bank ? 'cards' : 'hand')}</i>${bank ? 'Bank' : 'Other players'}</span>`;
  const p = g().players[index];
  return `<span class="party"><i style="background:${PLAYER_COLORS[p.color].dark}">${portrait(index)}</i><b>${esc(p.name)}</b></span>`;
}

// The same two rows handle player offers, counteroffers and fixed-price bank trades.
function tradeEditor() {
  const v = g();
  const bank = !ui.counter && (ui.partner === 'supply' || !v.legal.can.offer);
  const swap = supplySwap();
  const held = mine().hand;
  const row = side => {
    const pay = side === 'give';
    const title = pay ? 'You give' : 'You get';
    const other = pay ? 'want' : 'give';
    const party = pay ? v.me : ui.counter ? v.trade.from : null;
    return `<div class="trade-row ${side}">
      <div class="trade-party">${tradeParty(party, bank)}<strong>${title}</strong></div>
      ${RESOURCES.map(r => {
        const price = pay ? v.legal.rates[r] : 1;
        const n = bank ? (swap[side] === r ? price : 0) : ui[side][r];
        const max = pay ? held[r] : 99;
        const disabled = bank ? (pay ? !canSwap(r) : !v.bank[r] || swap.give === r) : ui[other][r] || n >= max;
        const note = pay ? `${held[r]} held${bank ? ' · ' + price + ':1' : ''}` : bank ? `${v.bank[r]} left` : '';
        const data = bank ? `data-act="swap" data-side="${side}"` : `data-act="step" data-group="${side}" data-d="1"`;
        return `<div class="trade-slot ${n ? 'selected' : ''}">
          <button class="pick-resource" ${data} data-res="${r}" data-key="trade-${side}-${r}"
            aria-label="${title} ${RES_NAMES[r]}, ${n} selected, ${note}" ${disabled ? 'disabled' : ''}>
            ${tradeArt(r)}<small>${note}</small>
          </button>
          ${n ? `<output>${pay ? '−' : '+'}${n}</output>` : ''}
          ${n && !bank ? `<button class="remove-resource" data-act="step" data-group="${side}" data-res="${r}" data-d="-1"
            aria-label="Remove one ${RES_NAMES[r]} from ${title}" data-key="remove-${side}-${r}">−</button>` : ''}
        </div>`;
      }).join('')}</div>`;
  };
  const original = ui.counter && RESOURCES.every(r => ui.want[r] === v.trade.give[r] && ui.give[r] === v.trade.want[r]);
  const ready = bank ? swap.give && swap.want : total(ui.want) && total(ui.give) && canPay(ui.give);
  const [action, label] = bank ? ['supply', 'Trade'] : original ? ['reply-yes', 'Accept']
    : ui.counter ? ['send-counter', 'Send counteroffer'] : ['offer', 'Send offer'];
  const hint = bank ? 'Choose what you want, then select a payment at your harbour rate.'
    : ui.counter ? 'Accept this offer, change the cards to counter, or decline.'
    : 'Choose what you want and what you’ll give. Everyone can respond.';
  const tab = (id, text, selected) => `<button data-act="partner" data-with="${id}" aria-pressed="${selected}">${text}</button>`;
  return sheet(bank ? 'Bank trade' : ui.counter ? 'Offer' : 'Player trade', `
    <p class="trade-instruction">${hint}</p>
    ${row('want')}${row('give')}
    <footer class="trade-footer">
      ${!bank && !canPay(ui.give) ? '<small>Reduce what you give to match your hand.</small>' : ''}
      ${!ui.counter && v.legal.can.offer ? `<div class="trade-tabs">${tab('players','Players',!bank)}${tab('supply','Bank',bank)}</div>` : ''}
      <div class="trade-buttons">
        ${ui.counter ? tradeButton('reply-no','Decline','close','reject') : tradeButton('close','Cancel','close','reject')}
        ${tradeButton(action, label, 'check', 'accept', ready, 'data-key="go"')}
      </div>
    </footer>`, { cls: 'exchange' });
}

const SHEETS = {
  trade: tradeEditor,
  discard() {
    const { owes } = g().legal;
    const n = total(ui.drop);
    return sheet('A storm hits', `<p>You are holding more than 7 cards. Choose ${owes} to lose.</p>
      <div class="tiles">${RESOURCES.map((r) => tile('drop', r, ui.drop[r], n < owes ? mine().hand[r] : ui.drop[r], `have ${mine().hand[r]}`)).join('')}</div>
      <div class="buttons split"><button class="btn gold" data-act="discard" data-key="go" ${n === owes ? '' : 'disabled'}>Discard ${n} of ${owes}</button></div>`, { close: false, cls: 'low slide' });
  },
  steal() {
    return sheet('Take a card from', `<div class="victims">${g().legal.victims.map((p) => `<button class="btn" data-act="steal" data-from="${p}">${seatDot(g().players[p].color)}${esc(g().players[p].name)}<small>${g().players[p].handSize} cards</small></button>`).join('')}</div>`, { close: false, cls: 'low slide' });
  },
  card() {
    const k = ui.confirm;
    const ready = g().legal.cards.includes(k);
    const stock = Math.min(2, total(g().bank));
    const why = k === 'relic' ? 'It already counts towards your points, and only you can see it.'
      : !myTurn() ? 'You can play it on your turn.' : g().cardPlayed ? 'You have already played a card this turn.'
        : mine().cards.every((c) => c.kind !== k || c.turn >= g().turn) ? 'You bought it this turn. You can play it from your next turn.' : 'You cannot play it right now.';
    let extra = '';
    let ok = ready;
    if (ready && k === 'salvage') {
      const n = total(ui.pick);
      extra = `<div class="tiles">${RESOURCES.map((r) => tile('pick', r, ui.pick[r], n < stock ? g().bank[r] : ui.pick[r], `have ${mine().hand[r]}`)).join('')}</div>`;
      ok = n === stock;
    }
    if (ready && k === 'levy') {
      extra = `<div class="tiles">${RESOURCES.map((r) => choice(r, ui.levy === r, false, `have ${mine().hand[r]}`, `data-act="levy" data-key="levy-${r}"`)).join('')}</div>`;
      ok = !!ui.levy;
    }
    return sheet(CARDS[k].name, `<div class="card-face ${k}">${icon(k)}<p>${CARDS[k].text}</p></div>${extra}
      <div class="buttons split">${ready ? `<button class="btn gold" data-act="play-card" data-key="go" ${ok ? '' : 'disabled'}>Play card</button>` : `<p class="muted">${why}</p>`}</div>`, { cls: 'slide' });
  },
  player() {
    const v = g();
    const p = v.players[ui.who];
    const row = (name, value, pic = '') => `<li><span>${pic && icon(pic)}${name}</span><b>${value}</b></li>`;
    return sheet(esc(p.name), `<ul class="facts">
      ${row('Points', `${p.light} of ${v.options.target}`)}${['road', 'town', 'castle'].map((k) => row(`${k[0].toUpperCase()}${k.slice(1)}s built`, `${PIECES[k] - p.left[k]} of ${PIECES[k]}`)).join('')}
      ${row('Resource cards', p.handSize, 'hand')}${row('Reach cards', p.cardCount, 'cards')}
      ${row('Fog Wardens played', `${p.wardens}${v.wardens.p === ui.who ? ' · Storm Warden +2' : ''}`, 'warden')}${row('Longest road', `${p.run}${v.longest.p === ui.who ? ' · Trailblazer +2' : ''}`, 'run')}</ul>`, { cls: 'slide' });
  },
  invite() {
    const url = shareUrl();
    return sheet('Scan to join', `<div class="qr-box">${qrPicture(url)}<p>Point a phone camera at this, or open</p><button class="copy" data-act="copy">${esc(url)}</button></div>`);
  },
  seat() {
    return sheet('Take a seat', `<form data-form="sit"><label for="name">Your name</label><input id="name" maxlength="16" value="${esc(localStorage.getItem('lantern.name') || '')}" placeholder="What should we call you?"><button class="btn gold big wide">Join the game</button></form>`);
  },
  menu() {
    const host = room.me !== null && room.me === room.host;
    const others = room.seats.map((s, i) => ({ ...s, i })).filter((s) => !s.bot && s.i !== room.me);
    const option = (key, name, text) => `<label class="switch"><input type="checkbox" data-setting="${key}" data-key="s-${key}" ${settings[key] ? 'checked' : ''}><i></i><span><b>${name}</b><small>${text}</small></span></label>`;
    return sheet('Menu', `<p>Game code <b class="code">${room.code}</b>. The game is saved, so you can leave and come back.</p>
      <div class="buttons"><button class="btn" data-act="share">${icon('share')}Invite people to watch</button></div>
      <div class="buttons table-tools"><button class="btn" data-act="help">${icon('help')}How to play</button><button class="btn" data-act="mute" data-key="m-mute">${icon(isMuted() ? 'muted' : 'sound')}${isMuted() ? 'Sound is off' : 'Sound is on'}</button><button class="btn" data-act="fit">${icon('fit')}Fit board</button></div>
      <h3>For you</h3>${option('tips', 'Tips', 'Short hints while you play, and stars on strong starting spots.')}${option('motion', 'Animations', 'Dice, cards and pieces move. Turn off for a calmer table.')}
      ${host && others.length ? `<h3>Players</h3><ul class="seat-list">${others.map((s) => `<li>${seatDot(s.color)}<b>${esc(s.name)}</b><span>${s.away ? 'Bot is playing' : s.online ? 'Connected' : 'Disconnected'}</span>
        <button class="btn small" data-act="away" data-seat="${s.i}" data-on="${s.away ? '' : '1'}">${s.away ? 'Give seat back' : 'Let a bot play'}</button></li>`).join('')}</ul><p class="muted">They take over again as soon as they make a move or reconnect.</p>` : ''}
      <div class="buttons"><button class="btn" data-act="home">Leave to home screen</button></div>`, { cls: 'slide' });
  },
  over() {
    const v = g();
    const rank = v.players.map((p, i) => ({ ...p, i })).sort((a, b) => (b.i === v.winner) - (a.i === v.winner) || b.light - a.light);
    const most = Math.max(1, ...Object.values(v.rolls));
    const top = rank[0];
    return sheet(v.winner === v.me ? 'You win!' : `${esc(top.name)} wins`, `
      <div class="champion" style="--p:${PLAYER_COLORS[top.color].main}"><svg viewBox="-40 -38 80 56" aria-hidden="true">${pieceArt('castle', top.color)}</svg><p><b>${esc(top.name)}</b> lit the way with ${top.light} points</p></div>
      <ol class="ranks">${rank.map((p, n) => `<li style="--p:${PLAYER_COLORS[p.color].main};--i:${n}"><i class="crest">${n + 1}</i><b>${esc(p.name)}</b>
        <span>${p.gained} gathered, ${p.stolen} taken, ${p.cards.filter((c) => c.kind === 'relic').length} relics</span><strong>${p.light}</strong></li>`).join('')}</ol>
      <h3>How the dice fell</h3><div class="histogram">${Array.from({ length: 11 }, (_, i) => i + 2).map((n) => `<div style="--i:${n}"><small>${v.rolls[n] || 0}</small><i style="height:${((v.rolls[n] || 0) / most) * 70}px"></i><b>${n}</b></div>`).join('')}</div>
      <div class="buttons split">${room.me !== null && room.me === room.host ? '<button class="btn gold" data-act="again">Play again</button>' : '<p class="muted">The host can start another game.</p>'}<button class="btn" data-act="home">Leave</button></div>`);
  },
  help() {
    const seats = room?.game?.players.length ?? room?.seats?.length ?? 4;
    const deck = deckFor(seats);
    const deckSize = (n) => Object.values(deckFor(n)).reduce((sum, x) => sum + x, 0);
    const build = (kind, name, note, cost) => `<li>${kind === 'cards' || kind === 'road' ? icon(kind, 'big') : `<svg class="model" viewBox="-29 -36 58 54" aria-hidden="true">${pieceArt(kind, 'amber')}</svg>`}<div><b>${name}</b><small>${note}</small></div><span class="cost">${costRow(cost)}</span></li>`;
    return sheet('How to play', `<div class="help">
      <p>Be the first to reach the points target on your own turn. The usual target is 10.</p>
      <h3>Setting up</h3><p>Everyone places a town and a road, going round the table and then back again. Your second town gives you one card from each tile it touches.</p>
      <h3>On your turn</h3>
      <p><b>1. Roll.</b> Every tile showing that number produces. Each town beside it earns 1 card and each castle earns 2. More dots under a number means it comes up more often.</p>
      <p><b>2. Trade.</b> Swap with other players, or give the bank 4 cards of one kind for any 1 card. A building on a harbour improves that to 3 for 1, or 2 for 1 for the resource shown.</p>
      <p><b>3. Build</b> as much as you can afford, then end your turn.</p>
      ${seats > 4 || !room?.game ? '<h3>Extra building turn</h3><p>With five or six players, when someone ends their turn the third player to their left gets a short one too. They can build, buy a card, play a card and trade with the bank, but not roll or trade with players. They can win in it.</p>' : ''}
      <h3>The numbers beside each player</h3><ul class="facts">${[['hand', 'Resource cards in hand'], ['cards', 'Reach cards in hand'], ['warden', 'Fog Wardens played'], ['run', 'Longest road']].map(([pic, text]) => `<li><span>${icon(pic)}${text}</span></li>`).join('')}</ul>
      <h3>What each tile gives</h3><ul class="lands">${RESOURCES.map((r) => `<li class="${r}">${icon(r, 'big')}<b>${RES_INFO[r].name}</b><small>${RES_INFO[r].from}</small></li>`).join('')}</ul>
      <h3>What you can build</h3><p>In the build costs, a faded picture is a card you still need.</p><ul class="cost-list" style="color:#ff9f1c">
        ${build('road', 'Road', `Extends your network. Dashed ferry lines count too. You have ${PIECES.road}.`, COSTS.road)}
        ${build('town', 'Town: 1 point', `Must join your roads and be at least two steps from any other building. You have ${PIECES.town}.`, COSTS.town)}
        ${build('castle', 'Castle: 2 points', `Replaces one of your towns, and you get that town piece back. You have ${PIECES.castle}.`, COSTS.castle)}
        ${build('cards', 'Reach card', 'Drawn at random. Play one a turn, starting the turn after you buy it.', COSTS.card)}</ul>
      <h3>Limits</h3><p>Everyone has ${PIECES.road} roads, ${PIECES.town} towns and ${PIECES.castle} castles. When a kind runs out you can’t build more of it, but turning a town into a castle gives you the town back.</p>
      <p>The bank holds ${supplyFor(seats)} cards of each resource and ${deckSize(seats)} reach cards${room?.game ? '' : `, or ${supplyFor(6)} and ${deckSize(6)} with five or six players`}. If there isn’t enough of a resource for everyone who earned it, nobody gets it, unless only one player earned it.</p>
      <h3>Rolling a 7</h3><p>Nobody gathers. Anyone holding more than 7 cards loses half of them, rounded down. Then the roller moves the fog, which stops a tile producing, and takes a random card from someone beside it.</p>
      <h3>Titles, worth 2 points each</h3><p><b>Trailblazer:</b> the longest unbroken run of roads, 5 or more. <b>Storm Warden:</b> the most Fog Wardens played, 3 or more. Someone has to beat you, not just match you, to take one.</p>
      <h3>Reach cards</h3><ul class="card-list">${Object.entries(CARDS).map(([k, c]) => `<li>${icon(k, 'big')}<div><b>${c.name}</b><small>${c.text} ${deck[k]} in the deck.</small></div></li>`).join('')}</ul></div>`);
  },
};

function paintSheet() {
  const v = room?.game;
  if (v && !ui.rolling) {
    if (!v.legal.owes) ui.drop = blank();
    if (v.phase !== 'over' && ui.sheet === 'over') ui.sheet = null;
    if (v.legal.owes && ui.sheet !== 'discard') { openSheet('discard'); return; }
    if (!v.legal.owes && ui.sheet === 'discard') ui.sheet = null;
    if (v.phase === 'steal' && myTurn() && ui.sheet !== 'steal') { openSheet('steal'); return; }
    if (ui.sheet === 'steal' && !(v.phase === 'steal' && myTurn())) ui.sheet = null;
    if (ui.sheet === 'trade') {
      const active = ui.counter ? v.trade && offerKey(v.trade) === ui.counter && !v.trade.replies[v.me] : v.legal.can.trade;
      if (!active) ui.sheet = null;
    }
    if (['seat', 'invite'].includes(ui.sheet)) ui.sheet = null;
  }
  if (!v && !['help', 'invite', 'seat', null].includes(ui.sheet)) ui.sheet = null;
  // After that only what you change in it moves.
  (ui.sheet && sheetRoot._name === ui.sheet ? refresh : paint)(sheetRoot, ui.sheet ? SHEETS[ui.sheet]() : '');
  sheetRoot._name = ui.sheet;
  app.inert = !!ui.sheet && !['discard', 'steal'].includes(ui.sheet); // those two leave the board free to look at
}

// ---------------------------------------------------------------- updates and animation

let queue = Promise.resolve();
let latest = 0;

function receive(message) {
  if (message.game && !message.game.legal) message.game.legal = NO_MOVES;
  if (message.game) latest = message.game.seq;
  const from = session;
  queue = queue.then(() => (session === from ? step(message) : null)).catch((e) => console.error(e));
}

/** True when we were away while one game ended and another began. */
const otherGame = (a, b) => b.seq < a.seq || (a.phase === 'over' && b.seq !== a.seq) || !!(a.seed && b.seed && a.seed !== b.seed);

async function step(message) {
  const from = session;
  let before = room?.game;
  const after = message.game;
  if (!after) {
    const wasPlaying = screen === 'table';
    room = message;
    if (wasPlaying) { board = null; freshTable(); document.body.classList.remove('side-open'); }
    renderLobby();
    paintSheet();
    return;
  }
  if (before && otherGame(before, after)) { before = null; board = null; screen = ''; freshTable(); }
  const fresh = !!before && after.seq === before.seq + 1;
  if (before && !fresh && after.seq !== before.seq) ui.last = null; // we missed a move, so the old tally may be wrong
  const rolled = fresh && after.events.find((e) => e.kind === 'roll');
  if (rolled) {
    ui.last = { sum: rolled.dice[0] + rolled.dice[1], gains: gainsOf(after) };
    // Hold the new state back until the dice have landed, unless we are running behind.
    if (!document.hidden && latest <= after.seq + 1) {
      ui.rolling = true;
      lockActions();
      paintTally();
      if (!still()) play('roll');
      await dice.throw(rolled.dice);
      ui.rolling = false;
      if (session !== from) return; // left while the dice were in the air
    }
  }
  show(message, before, fresh);
  if (rolled) board.flashNumber(after, ui.last.sum);
}

function gainsOf(v) {
  const out = {};
  for (const e of v.events) if (e.kind === 'gain') (out[e.p] ??= blank())[e.res] += e.n;
  return out;
}

/** Where cards joining or leaving my hand come from and go to. */
function handMoves(v) {
  const { me } = v;
  const from = {};
  let source = null;
  let sink = null;
  for (const e of v.events) {
    if (e.kind === 'gain' && e.p === me) (from[e.res] ??= []).push(...Array(e.n).fill(() => board.tilePoint(e.tile)));
    if ((e.kind === 'steal' || e.kind === 'levy') && e.p === me) (from[e.res] ??= []).push(...Array(e.n || 1).fill(() => panelPoint(e.from)));
    if ((e.kind === 'steal' || e.kind === 'levy') && e.from === me) sink = () => panelPoint(e.p);
    if (e.kind === 'deal' && (e.p === me || e.with === me)) source = sink = () => panelPoint(e.p === me ? e.with : e.p);
    if (e.kind === 'build' && e.p === me) sink ??= () => board.spotPoint(e.what, e.at);
  }
  const table = () => middle($('.board-host'));
  return { from: (r) => (from[r]?.pop() ?? source ?? table)(), to: () => (sink ?? table)() };
}

function show(message, before, fresh) {
  const v = message.game;
  room = message;
  if (screen !== 'table') before = null;
  renderTable(fresh && before ? handMoves(v) : undefined);
  if (!fresh || !before) {
    if (v.phase === 'over' && !ui.sheet && !ui.overSeen) openSheet('over');
    else if (v.seq === 0) announceTurn(v);
    return;
  }
  v.players.forEach((p, i) => { const more = p.light - before.players[i].light; if (more) bump($(`[data-player="${i}"] .light`)); if (more > 0) rise(`+${more} point${more > 1 ? 's' : ''}`, panelPoint(i)); });
  for (const e of v.events) animate(e, v);
  if (v.phase !== 'over' && (v.current !== before.current || (before.phase === 'setup' && v.phase === 'roll'))) announceTurn(v);
}

function announceTurn(v) {
  if (v.current !== v.me) return;
  play('turn');
  if (isExtraTurn(v)) banner('Extra building turn', 'Build, or trade with the bank', PLAYER_COLORS[mine().color].main);
  else banner('Your turn', v.phase === 'setup' ? 'Place a town' : 'Roll the dice', PLAYER_COLORS[mine().color].main);
  if (document.hidden) navigator.vibrate?.(120);
}

function animate(e, v) {
  const name = (p) => (p === v.me ? 'You' : v.players[p].name);
  switch (e.kind) {
    case 'gain': if (e.p === v.me) play('gain'); else fly(e.res, board.tilePoint(e.tile), panelPoint(e.p), e.n); break;
    case 'build': play(e.what); break;
    case 'fog': play('fog'); break;
    case 'tide': board.flashTiles(e.tiles); break;
    case 'reveal': board.flashTiles([e.tile]); break;
    case 'steal':
      if (e.p !== v.me && e.from !== v.me) fly('hand', panelPoint(e.from), panelPoint(e.p));
      if (e.from === v.me) toast(`${v.players[e.p].name} took 1 ${RES_NAMES[e.res]} from you.`);
      if (e.p === v.me) toast(`You took 1 ${RES_NAMES[e.res]} from ${v.players[e.from].name}.`);
      break;
    case 'levy': if (e.p !== v.me) fly(e.res, panelPoint(e.from), panelPoint(e.p), Math.min(e.n, 4)); break;
    case 'card': play('card'); if (e.p !== v.me) showcase({ art: e.card, name: CARDS[e.card].name, text: CARDS[e.card].text, who: `${v.players[e.p].name} plays` }); break;
    case 'buy':
      play('card');
      if (e.p === v.me) showcase({ art: e.card, name: CARDS[e.card].name, text: CARDS[e.card].text, who: 'You drew', flip: true });
      else fly('cards', middle($('.board-host')), panelPoint(e.p));
      break;
    case 'offer': if (e.p !== v.me) play('offer'); break;
    case 'deal':
      play('deal');
      if (e.p !== v.me && e.with !== v.me) { fly('hand', panelPoint(e.p), panelPoint(e.with)); fly('hand', panelPoint(e.with), panelPoint(e.p), 1, 120); }
      break;
    case 'supply': play('deal'); break;
    case 'title': play('title'); banner(e.title === 'longest' ? 'Trailblazer' : 'Storm Warden', `${name(e.p)} ${e.p === v.me ? 'take' : 'takes'} the title and 2 points`, PLAYER_COLORS[v.players[e.p].color].main); break;
    case 'win': play('win'); lanterns(); setTimeout(() => { if (room?.game?.phase === 'over' && !ui.overSeen) openSheet('over'); }, 1700); break;
  }
}

const panelPoint = (p) => middle($(`[data-player="${p}"]`));

// ---------------------------------------------------------------- clicks

async function share() {
  const url = shareUrl();
  if (navigator.share) {
    try { await navigator.share({ title: 'Lanternreach', text: 'Join my game of Lanternreach', url }); } catch (e) { if (e.name !== 'AbortError') await copy(); }
  } else await copy();
}
async function copy() {
  const url = shareUrl();
  try { await navigator.clipboard.writeText(url); toast('Link copied. Send it to your friends.'); } catch { toast(`Share this link: ${url}`); }
}

const actions = {
  async create() { if (!session) enter(await post('create', { name: myName() })); },
  resume(d) { enter(resumable[d.i]); },
  watch(d) { enter({ code: d.code, watch: true }); },
  'someone-else'() { invite.someoneElse = true; renderHome(); },
  forget() { if (session) { goHome(); return; } history.replaceState(null, '', location.pathname); refreshHome(); },
  help() { openSheet('help'); },
  close() { closeSheet(); },
  async leave() {
    if (isWatching()) { goHome(); return; }
    const { token } = session;
    if (await lobbySend({ type: 'leave' })) { memory.drop(token); goHome(); }
  },
  home() { goHome(); },
  share, copy,
  qr() { openSheet('invite'); },
  'take-seat'() { openSheet('seat'); },
  ready: (d) => lobbySend({ type: 'ready', ready: !!d.on }),
  'add-bot': () => lobbySend({ type: 'addBot' }),
  kick: (d) => lobbySend({ type: 'kick', seat: +d.seat }),
  color: (d) => lobbySend({ type: 'color', color: d.color }),
  map: (d) => lobbySend({ type: 'options', options: { map: d.map } }),
  opt: (d) => lobbySend({ type: 'options', options: { [d.k]: d.v } }),
  target: (d) => lobbySend({ type: 'options', options: { target: room.options.target + +d.d } }),
  reseed: () => lobbySend({ type: 'reseed' }),
  start: () => lobbySend({ type: 'start' }),
  again: () => lobbySend({ type: 'again' }),
  away: (d) => lobbySend({ type: 'away', seat: +d.seat, away: !!d.on }),

  roll() { ui.rolledAt = performance.now(); return send({ type: 'roll' }); },
  end() {
    // End turn appears where Roll was, so the second half of a double click must not land on it.
    if (performance.now() - ui.rolledAt < 700) return null;
    ui.mode = null;
    return send({ type: 'end' });
  },
  place() { if (ui.target && board.selected != null) return pickSpot(ui.target, board.selected); return null; },
  unplace() {
    if (board.selected != null) { board.select(null); paintPlacing(); } else { ui.mode = null; renderTable(); }
  },
  mode(d) { ui.mode = ui.mode === d.kind ? null : d.kind; renderTable(); },
  why(d) {
    const me = mine();
    if (!me) { toast('You are watching this game.'); return; }
    if (PIECES[d.kind] && !me.left[d.kind]) { toast(`You have placed all ${PIECES[d.kind]} of your ${d.kind}s.${d.kind === 'town' && me.left.castle ? ' Turn one into a castle to get a town back.' : ''}`); return; }
    const why = whyNot(d.kind); toast(why ? `${d.kind[0].toUpperCase()}${d.kind.slice(1)}: ${why[0].toLowerCase()}${why.slice(1)}.` : 'Try again.'); },
  buy() { ui.mode = null; return send({ type: 'buy' }); },
  trade() { openTrade(); },
  partner(d) { ui.partner = d.with; paintSheet(); },
  /** With the supply, one tap picks the whole price. Tapping it again takes it back. */
  swap(d) {
    const now = supplySwap();
    ui.swap = { ...now, [d.side]: now[d.side] === d.res ? null : d.res };
    if (d.side === 'give' && ui.swap.want === d.res) ui.swap.want = null;
    paintSheet();
  },
  player(d) { openSheet('player', { who: +d.player }); },
  step(d) {
    ui[d.group][d.res] += +d.d;
    paintSheet();
  },
  async offer() { if (await send({ type: 'offer', give: ui.give, want: ui.want })) closeSheet(); },
  async supply() {
    const { give, want } = supplySwap();
    if (give && want && await send({ type: 'supply', give, want })) closeSheet();
  },
  withdraw: () => send({ type: 'withdraw' }),
  deal: (d) => send({ type: 'deal', with: +d.with }),
  async 'reply-yes'() {
    if (await send({ type: 'reply', answer: 'yes' }) && ui.sheet === 'trade') closeSheet();
  },
  async 'reply-no'() {
    try { await post('act', { ...session, action: { type: 'reply', answer: 'no' }, game: true }); } catch (e) {
      if (!/no offer/.test(e.message)) toast(e.message); // it closed while they were declining, which is fine
    }
  },
  'reply-counter'() {
    const { give, want } = g().trade;
    openSheet('trade', {
      counter: offerKey(g().trade), want: { ...give }, give: { ...want },
    });
  },
  async 'send-counter'() {
    // The server always reads offers from the point of view of whoever's turn it is.
    if (await send({ type: 'reply', answer: 'counter', give: ui.want, want: ui.give })) closeSheet();
  },
  discard: () => send({ type: 'discard', cards: ui.drop }),
  steal: (d) => send({ type: 'steal', from: +d.from }),
  card(d) { openSheet('card', { confirm: d.card }); },
  levy(d) { ui.levy = d.res; paintSheet(); },
  async 'play-card'() {
    const a = { type: 'card', card: ui.confirm };
    if (a.card === 'salvage') a.want = ui.pick;
    if (a.card === 'levy') a.res = ui.levy;
    ui.mode = null;
    if (await send(a)) closeSheet();
  },
  'tip-done'(d) { markTip(d.tip); paintCoach(); },
  'tips-off'() { setSetting('tips', false); paintCoach(); paintTargets(); toast('Tips are off. You can turn them back on in the menu.'); },
  menu() { openSheet('menu'); },
  results() { openSheet('over'); },
  mute() { toggleMute(); if (ui.sheet) paintSheet(); },
  zoom(d) { board.zoomAt(Number(d.factor)); },
  fit() { if (ui.sheet) closeSheet(); board.fit(); },
  side() { ui.side = !ui.side; $('.log')._seen = false; renderTable(); if (ui.side && innerWidth > 1100) $('#chat')?.focus(); },
};

document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  if (el.dataset.act === 'veil') { if (e.target === el) closeSheet(); return; }
  const slow = !['step', 'levy'].includes(el.dataset.act);
  if (slow && el._busy) return;
  el._busy = true;
  try { await actions[el.dataset.act]?.(el.dataset); } catch (err) { toast(err.message); }
  el._busy = false;
});

document.addEventListener('change', async (e) => {
  const { opt, setting } = e.target.dataset ?? {};
  if (opt && !await lobbySend({ type: 'options', options: { [opt]: e.target.checked } }) && screen === 'lobby') {
    $('.setup')._html = null; // put the switch back where the game says it is
    renderLobby();
  }
  if (setting) { setSetting(setting, e.target.checked); if (screen === 'table') paintTargets(); }
});

const forms = {
  async join() { if (!session) enter(await post('join', { name: myName(), code: $('#code').value })); },
  async accept() { if (!session) enter(await post('join', { name: myName(), code: invite.code })); },
  async sit() { const { code, token } = session; if (token) return; const seat = await post('join', { name: myName(), code }); closeSheet(); enter(seat); },
  seed: () => lobbySend({ type: 'reseed', seed: $('#seed').value }),
  async chat() {
    const input = $('#chat');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    if (!await lobbySend({ type: 'chat', text }) && !input.value) input.value = text;
  },
};
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  if (form._busy) return; // a double click must not take two seats
  form._busy = form.dataset.form !== 'chat';
  try { await forms[form.dataset.form]?.(); } catch (err) { toast(err.message); }
  form._busy = false;
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (ui.sheet && !['discard', 'steal'].includes(ui.sheet)) closeSheet();
  else if (screen === 'table' && ui.target && (ui.mode || board.selected != null)) actions.unplace();
});

// Opening another invite in the same tab.
window.addEventListener('hashchange', () => {
  const code = hashCode();
  if (session && code && code !== session.code) {
    goHome();
    history.replaceState(null, '', `#${code}`);
  }
  if (!session) refreshHome();
});

// ---------------------------------------------------------------- start

startSea($('#sea'));
fetch('api/info').then((r) => r.json()).then((d) => { info = d; if (screen === 'lobby') renderLobby(); }).catch(() => {});
try { session = JSON.parse(sessionStorage.getItem('lantern.session')); } catch { session = null; }
// A fresh invite wins over the game this tab was in before.
if (session && hashCode() && hashCode() !== session.code) session = null;
if (session) connect(); else refreshHome();
