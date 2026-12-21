// Lanternreach in the browser: home, lobby and table.

import { MAPS, RESOURCES } from './engine/maps.js';
import { CARDS, COSTS, total } from './engine/game.js';
import { BoardView, boardPicture, mapSilhouette, pieceArt, PLAYER_COLORS } from './board.js';
import { icon, RES_INFO } from './icons.js';
import { isMuted, play, toggleMute } from './sound.js';
import { startSea } from './sea.js';
import { generateBoard } from './engine/maps.js';

const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');
const sheetRoot = $('#sheet-root');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

let session = null; // { code, token }
let room = null; // last message from the server
let stream = null;
let info = { addresses: [], port: location.port };
let resumable = [];
let board = null;
let screen = '';

const blank = () => Object.fromEntries(RESOURCES.map((r) => [r, 0]));
const ui = {
  mode: null, sheet: null, give: blank(), want: blank(), pick: blank(), levy: null,
  side: innerWidth > 1350, confirm: null, rolling: false, dice: null, seenChat: 0, counter: false,
};

// ---------------------------------------------------------------- talking to the server

async function post(path, body) {
  let res;
  try {
    res = await fetch(`api/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Cannot reach the game. Is it still running on the host computer?');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'That did not work. Try again.');
  return data;
}

async function send(action, game = true) {
  try {
    await post('act', { ...session, action, game });
    return true;
  } catch (e) {
    toast(e.message);
    return false;
  }
}
const lobbySend = (action) => send(action, false);

const memory = {
  all() { try { return JSON.parse(localStorage.getItem('lantern.games')) || []; } catch { return []; } },
  add(g) { localStorage.setItem('lantern.games', JSON.stringify([g, ...this.all().filter((x) => x.token !== g.token)].slice(0, 12))); },
  drop(token) { localStorage.setItem('lantern.games', JSON.stringify(this.all().filter((x) => x.token !== token))); },
};

function enter(s) {
  session = { code: s.code, token: s.token };
  memory.add(session);
  // Each browser tab keeps its own seat, so two people can share a computer in two tabs.
  sessionStorage.setItem('lantern.session', JSON.stringify(session));
  history.replaceState(null, '', `#${session.code}`);
  connect();
}

function connect() {
  stream?.close();
  stream = new EventSource(`api/events?code=${session.code}&token=${encodeURIComponent(session.token)}`);
  stream.onopen = () => document.body.classList.remove('offline');
  stream.onmessage = (e) => receive(JSON.parse(e.data));
  stream.onerror = async () => {
    document.body.classList.add('offline');
    if (stream.readyState !== EventSource.CLOSED) return;
    // Refused rather than dropped: find out whether the seat still exists.
    try {
      const { games } = await post('check', { games: [session] });
      if (!games.length) { goHome('That game is no longer available.'); return; }
    } catch { /* server is down; keep trying */ }
    setTimeout(() => { if (session) connect(); }, 2500);
  };
}

function goHome(message) {
  stream?.close();
  stream = null;
  session = null;
  room = null;
  board = null;
  screen = '';
  closeSheet();
  sessionStorage.removeItem('lantern.session');
  history.replaceState(null, '', location.pathname);
  document.body.classList.remove('offline');
  if (message) toast(message);
  refreshHome();
}

let toastTimer;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3600);
}

/** Replace markup only when it changed, so buttons are never swapped out mid-click. */
function paint(el, html) {
  if (!el || el._html === html) return;
  const focus = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  el._html = html;
  el.innerHTML = html;
  if (focus) el.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus();
}

// ---------------------------------------------------------------- home

async function refreshHome() {
  renderHome();
  try {
    const { games } = await post('check', { games: memory.all() });
    resumable = games;
    if (!session) renderHome();
  } catch (e) { toast(e.message); }
}

const lanternArt = `<svg class="hero-art" viewBox="-300 -210 600 260" aria-hidden="true">
  <defs><radialGradient id="h-glow"><stop offset="0" stop-color="#ffdf8f" stop-opacity=".9"/><stop offset="1" stop-color="#ffb636" stop-opacity="0"/></radialGradient>
  <linearGradient id="h-beam"><stop offset="0" stop-color="#ffe9a8" stop-opacity=".7"/><stop offset="1" stop-color="#ffe9a8" stop-opacity="0"/></linearGradient></defs>
  <circle cy="-122" r="150" fill="url(#h-glow)" opacity=".5"/>
  <g class="hero-beam"><path d="M0-122 300-190v110z" fill="url(#h-beam)"/><path d="M0-122 300-190v110z" fill="url(#h-beam)" transform="scale(-1 1)"/></g>
  <path d="M-210 34c30-34 74-30 98-52 20-18 52-20 74-8 26-20 62-14 84 8 26 2 40 24 78 24 34 2 60 12 82 28z" fill="#0a2233"/>
  <path d="M-150 36c36-26 70-16 96-34 36-12 80-10 104 6 34 0 62 12 96 28z" fill="#0f3145"/>
  <path d="M-24 6-14-96h28L24 6q-24 8-48 0z" fill="#e8483d"/><path d="m-20.500-30 3-32h35l3 32zM-24 6l1-12h46l1 12q-24 8-48 0z" fill="#fbf3e2"/><path d="M2-96h12L24 6Q13 9 2 9z" fill="#08131f" opacity=".22"/>
  <path d="M-20-96h40v-6h-40z" fill="#fbf3e2"/><path d="M-12-102h24v-32h-24z" fill="#ffe9a8"/><path d="M-4-102v-32M4-102v-32" stroke="#c98a1c" stroke-width="2"/><path d="M-17-134h34L0-158z" fill="#e8483d"/><circle cy="-160" r="3.500" fill="#fbf3e2"/>
  <g fill="#ffd35c"><circle cx="-104" cy="10" r="3"/><circle cx="-92" cy="16" r="2"/><circle cx="82" cy="8" r="3"/><circle cx="110" cy="18" r="2.500"/><circle cx="140" cy="22" r="2"/></g>
</svg>`;

function renderHome() {
  screen = 'home';
  const code = /^#[A-Za-z]{4}$/.test(location.hash) ? location.hash.slice(1).toUpperCase() : '';
  const typed = $('#name')?.value ?? localStorage.getItem('lantern.name') ?? '';
  const typedCode = $('#code')?.value || code;
  app.className = 'home';
  paint(app, `
    <section class="hero">${lanternArt}<h1>Lanternreach</h1><p>Settle a dark archipelago. Trade, build and light the way before your friends do.</p></section>
    <section class="panel home-card">
      <label for="name">Your name</label>
      <input id="name" maxlength="16" autocomplete="nickname" placeholder="What should we call you?">
      <div class="home-actions">
        <form data-form="join" class="join"><label for="code" class="sr">Game code</label>
          <input id="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="CODE">
          <button class="btn ${code ? 'gold' : ''}">Join game</button></form>
        <span class="or">or</span>
        <button class="btn ${code ? '' : 'gold'} wide" data-act="create">Start a new game</button>
      </div>
      ${resumable.length ? `<h2>Pick up where you left off</h2><ul class="resume">${resumable.map((g, i) => `
        <li><button class="row" data-act="resume" data-i="${i}"><b>${esc(g.code)}</b><span>${g.players.map(esc).join(', ')}</span><em>${g.over ? 'Finished' : g.started ? 'In progress' : 'In lobby'}</em></button></li>`).join('')}</ul>` : ''}
    </section>
    <button class="link" data-act="help">How to play</button>`);
  $('#name').value = typed;
  $('#code').value = typedCode;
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
  ['gentleFog', 'Gentle fog', 'The fog cannot settle on anyone who has 2 light or less.'],
  ['evenDice', 'Even dice', 'Rolls are drawn from a shuffled set of all 36 combinations, so luck evens out.'],
];

function shareUrl() {
  const onHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const base = onHost && info.addresses[0] ? `http://${info.addresses[0]}:${info.port}` : location.origin;
  return `${base}/#${room.code}`;
}

const seatDot = (color) => `<i class="dot" style="--p:${PLAYER_COLORS[color].main};--pd:${PLAYER_COLORS[color].dark}"></i>`;

function renderLobby() {
  screen = 'lobby';
  app.className = 'lobby';
  const host = room.me === room.host;
  const o = room.options;
  const map = MAPS.find((m) => m.id === o.map);
  const taken = new Set(room.seats.map((s) => s.color));
  const lock = host ? '' : 'disabled';
  if (!$('.lobby-grid', app)) app._html = null;
  if (!$('.lobby-grid')) app.innerHTML = '<div class="lobby-grid"><section class="panel seats"></section><section class="stage"></section><section class="panel setup"></section></div>';

  paint($('.seats'), `
    <header class="bar"><h1>Lanternreach</h1><button class="btn small" data-act="leave">Leave</button></header>
    <div class="invite"><span>Game code</span><strong>${room.code}</strong>
      <span>Friends on your Wi-Fi can open</span><button class="copy" data-act="copy" title="Copy this link">${esc(shareUrl())}</button></div>
    <h2>Players <small>${room.seats.length} of 6</small></h2>
    <ul class="seat-list">${room.seats.map((s, i) => `<li class="${s.online ? '' : 'gone'}">${seatDot(s.color)}<b>${esc(s.name)}</b>
      <span>${s.bot ? 'Bot' : i === room.host ? 'Host' : s.online ? '' : 'Away'}${i === room.me ? ' (you)' : ''}</span>
      ${host && i !== room.me ? `<button class="icon-btn" data-act="kick" data-seat="${i}" aria-label="Remove ${esc(s.name)}">${icon('close')}</button>` : ''}</li>`).join('')}</ul>
    ${host && room.seats.length < 6 ? '<button class="btn wide" data-act="add-bot">Add a bot</button>' : ''}
    <h2>Your colour</h2>
    <div class="swatches">${Object.keys(PLAYER_COLORS).map((c) => `<button data-act="color" data-color="${c}" aria-label="${c}" ${taken.has(c) && room.seats[room.me].color !== c ? 'disabled' : ''} class="${room.seats[room.me].color === c ? 'on' : ''}" style="--p:${PLAYER_COLORS[c].main};--pd:${PLAYER_COLORS[c].dark}"></button>`).join('')}</div>`);

  paint($('.stage'), `
    <div class="stage-map">${boardPicture(room.preview)}</div>
    <div class="stage-foot"><div><h2>${esc(map.name)}</h2><p>${esc(map.blurb)}</p></div>
      ${host ? `<button class="btn" data-act="reseed">${icon('shuffle')}Shuffle board</button>` : ''}</div>
    ${host ? `<button class="btn gold big" data-act="start" ${room.seats.length < 2 ? 'disabled' : ''}>${room.seats.length < 2 ? 'Add a bot or invite a friend to start' : `Start with ${room.seats.length} players`}</button>`
    : `<p class="waiting">Waiting for ${esc(room.seats[room.host]?.name ?? 'the host')} to start the game</p>`}`);

  paint($('.setup'), `
    <h2>Map</h2>
    <div class="maps">${MAPS.map((m) => `<button data-act="map" data-map="${m.id}" data-key="map-${m.id}" class="${m.id === o.map ? 'on' : ''}" ${lock} title="${esc(m.blurb)}">${silhouettes[m.id]}<b>${esc(m.name)}</b><small>${m.random ? 'Random' : m.players} ${m.random ? '' : 'players'}</small></button>`).join('')}</div>
    <h2>Layout</h2>
    <div class="seg"><button data-act="opt" data-k="layout" data-v="balanced" class="${o.layout === 'balanced' ? 'on' : ''}" ${lock}>Balanced</button><button data-act="opt" data-k="layout" data-v="wild" class="${o.layout === 'wild' ? 'on' : ''}" ${lock}>Pure chance</button></div>
    <div class="stepper-row"><h2>Light needed to win</h2><div class="stepper"><button data-act="target" data-d="-1" data-key="t-" aria-label="Fewer" ${host && o.target > 6 ? '' : 'disabled'}>−</button><output>${o.target}</output><button data-act="target" data-d="1" data-key="t+" aria-label="More" ${host && o.target < 16 ? '' : 'disabled'}>+</button></div></div>
    <h2>Twists</h2>
    ${TWISTS.map(([k, name, text]) => `<label class="switch"><input type="checkbox" data-opt="${k}" data-key="o-${k}" ${o[k] ? 'checked' : ''} ${lock}><i></i><span><b>${name}</b><small>${text}</small></span></label>`).join('')}
    ${room.seed ? `<form class="seed" data-form="seed"><label for="seed">Board code <small>(use the same one again for the same board)</small></label><input id="seed" maxlength="24" value="${esc(room.seed)}" ${lock}>${host ? '<button class="btn small">Use</button>' : ''}</form>` : ''}`);
}

// ---------------------------------------------------------------- the table

const costRow = (cost) => Object.entries(cost).map(([r, n]) => icon(r).repeat(n)).join('');
const g = () => room.game;
const mine = () => g().players[g().me];
const myTurn = () => g().current === g().me;
const nameOf = (p) => (p === g().me ? 'You' : esc(g().players[p].name));

function renderTable() {
  if (screen !== 'table') {
    screen = 'table';
    app.className = 'table';
    app._html = null;
    app.innerHTML = `
      <section class="players" aria-label="Players"></section>
      <section class="centre"><div class="prompt" role="status" aria-live="polite"></div><div class="board-host"></div>
        <div class="tools"></div><div class="dice-tray"></div><div class="offer"></div></section>
      <aside class="side panel"><header><h2>Ship's log</h2><button class="icon-btn" data-act="side" aria-label="Close log">${icon('close')}</button></header>
        <ol class="log"></ol><form data-form="chat"><label for="chat" class="sr">Message</label><input id="chat" maxlength="200" autocomplete="off" placeholder="Say something"><button class="btn small">Send</button></form></aside>
      <section class="dock"><div class="hand"></div><div class="actions"></div></section>`;
    board = new BoardView($('.board-host'), pickSpot);
    board.onArm = () => toast('Tap again to confirm.');
  }
  document.body.classList.toggle('side-open', ui.side);
  paintPlayers();
  paintPrompt();
  paintHand();
  paintActions();
  paintTools();
  paintDice();
  paintOffer();
  paintLog();
  board.update(g());
  paintTargets();
  paintSheet();
}

function paintPlayers() {
  const v = g();
  // Start the list from the player after you, with you last, following turn order.
  const order = v.players.map((_, i) => (v.me + 1 + i) % v.players.length);
  paint($('.players'), order.map((i) => {
    const p = v.players[i];
    const seat = room.seats[i];
    const c = PLAYER_COLORS[p.color];
    const busy = v.phase === 'discard' ? v.owes[i] : v.current === i;
    const reply = v.trade?.replies[i];
    const status = seat.away ? 'Bot is playing' : !seat.online ? 'Disconnected' : '';
    return `<article class="player ${busy && v.phase !== 'over' ? 'turn' : ''} ${i === v.me ? 'me' : ''}" data-player="${i}" style="--p:${c.main};--pd:${c.dark};--pl:${c.light}">
      <header><b>${esc(p.name)}</b>${status ? `<em>${status}</em>` : p.bot ? '<em>Bot</em>' : ''}<span class="light" title="Light">${icon('light')}${p.light}</span></header>
      <div class="stats"><span title="Resource cards">${icon('hand')}${p.handSize}</span><span title="Reach cards">${icon('cards')}${p.cardCount}</span>
        <span title="Fog Wardens played" class="${v.wardens.p === i ? 'best' : ''}">${icon('warden')}${p.wardens}</span><span title="Longest run of causeways" class="${v.longest.p === i ? 'best' : ''}">${icon('causeway')}${p.run}</span></div>
      ${v.wardens.p === i ? '<div class="title-chip">Storm Warden +2</div>' : ''}${v.longest.p === i ? '<div class="title-chip">Long Light +2</div>' : ''}
      ${reply ? `<div class="bubble ${reply.answer}">${{ yes: 'Deal', no: 'No thanks', counter: 'Counter-offer' }[reply.answer]}</div>` : ''}
    </article>`;
  }).join(''));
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
    const doing = { setup: 'is settling', roll: 'is about to roll', fog: 'is moving the fog', steal: 'is choosing who to take from', crew: 'is laying causeways', main: 'is trading and building' }[v.phase];
    return [`${who} ${doing}`, ''];
  }
  if (v.phase === 'setup') {
    const second = v.setup.step >= v.players.length;
    return v.setup.vertex === null
      ? [`Place your ${second ? 'second' : 'first'} beacon`, second ? 'You start with one card from each tile it touches.' : 'Look for spots touching high-dot numbers and different terrain.']
      : ['Now add a causeway', 'It has to touch the beacon you just placed.'];
  }
  if (v.phase === 'roll') return ['Your turn', v.legal.cards.length ? 'Roll the dice, or play a card first.' : 'Roll the dice.'];
  if (v.phase === 'fog') return ['Move the fog', 'It stops that tile producing and lets you take a card from someone beside it.'];
  if (v.phase === 'steal') return ['Take a card', 'Choose who to take it from.'];
  if (v.phase === 'crew') return ['Causeway Crew', `Place ${v.freeCauseways} free causeway${v.freeCauseways > 1 ? 's' : ''}.`];
  if (ui.mode) return [`Choose where to build your ${ui.mode}`, 'Press the button again to cancel.'];
  return ['Your turn', 'Trade and build, then end your turn.'];
}

function paintPrompt() {
  const [title, sub] = promptText();
  const el = $('.prompt');
  el.classList.toggle('mine', myTurn() || !!g().legal.owes);
  paint(el, `<b>${title}</b>${sub ? `<span>${sub}</span>` : ''}`);
}

function paintHand() {
  const v = g();
  const me = mine();
  const kinds = [...new Set(me.cards.map((c) => c.kind))];
  paint($('.hand'), `
    <div class="res-cards">${RESOURCES.map((r) => `<div class="res ${r} ${me.hand[r] ? '' : 'none'}" data-res="${r}" title="${RES_INFO[r].name}: ${me.hand[r]}. The supply takes ${v.legal.rates[r]} for 1.">${icon(r)}<b>${me.hand[r]}</b><small>${RES_INFO[r].name}</small></div>`).join('')}</div>
    ${kinds.length ? `<div class="reach-cards">${kinds.map((k) => {
    const n = me.cards.filter((c) => c.kind === k).length;
    const ready = v.legal.cards.includes(k);
    return `<button class="reach ${k} ${ready ? 'ready' : ''}" data-act="card" data-card="${k}" data-key="card-${k}" title="${esc(CARDS[k].text)}">${icon(k)}<span>${CARDS[k].name}</span>${n > 1 ? `<b>${n}</b>` : ''}</button>`;
  }).join('')}</div>` : ''}`);
}

function paintActions() {
  const v = g();
  const { can } = v.legal;
  const me = mine();
  const build = (kind, label, cost, left) => {
    const on = ui.mode === kind;
    return `<button class="build ${on ? 'on' : ''}" data-act="${kind === 'card' ? 'buy' : 'mode'}" data-kind="${kind}" data-key="b-${kind}" ${can[kind === 'card' ? 'buy' : kind] ? '' : 'disabled'} style="color:${PLAYER_COLORS[me.color].main}">
      ${icon(kind === 'card' ? 'cards' : kind, 'big')}<span>${label}</span><i class="cost">${costRow(cost)}</i><small>${left} left</small></button>`;
  };
  const main = v.phase === 'over'
    ? `<button class="btn gold big" data-act="results" data-key="main">See results</button>`
    : can.roll ? `<button class="btn gold big" data-act="roll" data-key="main">${icon('dice')}Roll</button>`
      : `<button class="btn ${can.end ? 'gold' : ''} big" data-act="end" data-key="main" ${can.end ? '' : 'disabled'}>${icon('end')}End turn</button>`;
  paint($('.actions'), `
    ${build('causeway', 'Causeway', COSTS.causeway, me.left.causeway)}${build('beacon', 'Beacon', COSTS.beacon, me.left.beacon)}
    ${build('lighthouse', 'Lighthouse', COSTS.lighthouse, me.left.lighthouse)}${build('card', 'Card', COSTS.card, v.deckLeft)}
    <button class="build trade" data-act="trade" data-key="b-trade" ${can.trade && total(me.hand) ? '' : 'disabled'}>${icon('trade', 'big')}<span>Trade</span></button>${main}`);
}

function paintTools() {
  const unread = !ui.side && (room.chat.at(-1)?.n ?? 0) > ui.seenChat;
  paint($('.tools'), `
    <button class="icon-btn" data-act="menu" aria-label="Menu" title="Menu">${icon('menu')}</button>
    <button class="icon-btn" data-act="help" aria-label="How to play" title="How to play">${icon('help')}</button>
    <button class="icon-btn" data-act="mute" aria-label="${isMuted() ? 'Turn sound on' : 'Turn sound off'}" title="Sound">${icon(isMuted() ? 'muted' : 'sound')}</button>
    <button class="icon-btn" data-act="fit" aria-label="Fit board to screen" title="Fit board">${icon('fit')}</button>
    <button class="icon-btn ${unread ? 'unread' : ''}" data-act="side" aria-label="Log and chat" title="Log and chat">${icon('log')}</button>`);
}

const PIP_SPOTS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
const die = (n, cls) => `<div class="die ${cls}">${Array.from({ length: 9 }, (_, i) => `<i class="${PIP_SPOTS[n].includes(i) ? 'on' : ''}"></i>`).join('')}</div>`;

function paintDice() {
  const dice = ui.dice || g().dice;
  paint($('.dice-tray'), dice ? `<div class="dice ${ui.rolling ? 'rolling' : ''}" aria-label="Rolled ${dice[0] + dice[1]}">${die(dice[0], 'a')}${die(dice[1], 'b')}</div>` : '');
}

const pile = (hand) => RESOURCES.filter((r) => hand[r]).map((r) => `<span class="chip">${icon(r)}${hand[r]}</span>`).join('') || '<span class="chip">Nothing</span>';

function paintOffer() {
  const v = g();
  const t = v.trade;
  const el = $('.offer');
  if (!t) { ui.counter = false; paint(el, ''); return; }
  if (t.from === v.me) {
    paint(el, `<div class="panel offer-card"><h3>Your offer</h3><div class="swap"><div><small>You give</small>${pile(t.give)}</div>${icon('trade')}<div><small>You get</small>${pile(t.want)}</div></div>
      <ul>${v.players.map((p, i) => {
      if (i === v.me) return '';
      const r = t.replies[i];
      const affordable = r && r.answer !== 'no' && RESOURCES.every((x) => mine().hand[x] >= r.give[x]);
      return `<li>${seatDot(p.color)}<b>${esc(p.name)}</b>${!r ? '<em>Thinking</em>' : r.answer === 'no' ? '<em>Said no</em>'
        : `${r.answer === 'counter' ? `<span class="counter">wants ${pile(r.give)} for ${pile(r.want)}</span>` : ''}<button class="btn small gold" data-act="deal" data-with="${i}" ${affordable ? '' : 'disabled'}>Trade</button>`}</li>`;
    }).join('')}</ul><button class="btn small" data-act="withdraw">Withdraw offer</button></div>`);
    return;
  }
  const reply = t.replies[v.me];
  if (reply) { paint(el, ''); return; }
  const canPay = RESOURCES.every((r) => mine().hand[r] >= t.want[r]);
  paint(el, `<div class="panel offer-card"><h3>${esc(v.players[t.from].name)} wants to trade</h3>
    <div class="swap"><div><small>You give</small>${pile(t.want)}</div>${icon('trade')}<div><small>You get</small>${pile(t.give)}</div></div>
    <div class="buttons"><button class="btn small gold" data-act="reply-yes" ${canPay ? '' : 'disabled'}>${canPay ? 'Accept' : 'Not enough cards'}</button>
    <button class="btn small" data-act="reply-counter" ${total(mine().hand) ? '' : 'disabled'}>Counter</button><button class="btn small" data-act="reply-no">Decline</button></div></div>`);
}

function paintLog() {
  const v = g();
  const el = $('.log');
  const atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 60;
  if (ui.side) ui.seenChat = room.chat.at(-1)?.n ?? 0;
  const chat = room.chat.slice(-30).map((c) => `<li class="chat"><b style="color:${PLAYER_COLORS[room.seats[c.p]?.color ?? 'ivory'].light}">${esc(room.seats[c.p]?.name ?? 'Someone')}</b> ${esc(c.text)}</li>`).join('');
  paint(el, v.log.slice(-60).map((l) => `<li ${l.p === null ? 'class="note"' : `style="--p:${PLAYER_COLORS[v.players[l.p].color].main}"`}>${esc(l.text)}</li>`).join('') + (chat ? `<li class="chat-head">Chat</li>${chat}` : ''));
  if (atEnd || !el._seen) { el.scrollTop = el.scrollHeight; el._seen = true; }
}

function paintTargets() {
  const v = g();
  const { legal } = v;
  const color = mine().color;
  if (ui.mode && !legal.can[ui.mode]) ui.mode = null;
  let kind = null;
  if (myTurn() && !ui.rolling) {
    if (v.phase === 'setup') kind = v.setup.vertex === null ? 'beacon' : 'causeway';
    else if (v.phase === 'crew') kind = 'causeway';
    else if (v.phase === 'fog') kind = 'fog';
    else if (v.phase === 'main') kind = ui.mode;
  }
  board.setTargets(kind, kind ? legal[kind] : [], color);
}

async function pickSpot(kind, id) {
  if (ui.sending) return;
  ui.sending = true;
  ui.mode = null;
  await send({ type: kind, at: id });
  ui.sending = false;
}

// ---------------------------------------------------------------- sheets (dialogs)

function openSheet(name, extra = {}) {
  Object.assign(ui, { sheet: name, pick: blank(), levy: null, ...extra });
  paintSheet();
  sheetRoot.querySelector('button:not(:disabled), input')?.focus({ preventScroll: true });
}
function closeSheet() {
  ui.sheet = null;
  paint(sheetRoot, '');
}

const stepper = (group, r, value, max) => `<div class="pick-res"><span>${icon(r, 'big')}<small>${RES_INFO[r].name}</small></span>
  <div class="stepper"><button data-act="step" data-group="${group}" data-res="${r}" data-d="-1" data-key="${group}-${r}-" aria-label="One less ${r}" ${value > 0 ? '' : 'disabled'}>−</button><output>${value}</output>
  <button data-act="step" data-group="${group}" data-res="${r}" data-d="1" data-key="${group}-${r}+" aria-label="One more ${r}" ${value < max ? '' : 'disabled'}>+</button></div></div>`;

const sheet = (title, body, { close = true, cls = '' } = {}) => `<div class="veil ${cls}" ${close ? 'data-act="veil"' : ''}><div class="panel sheet" role="dialog" aria-modal="true" aria-label="${title}">
  <header><h2>${title}</h2>${close ? `<button class="icon-btn" data-act="close" aria-label="Close" data-key="close">${icon('close')}</button>` : ''}</header>${body}</div></div>`;

/** If this trade can be made with the supply, the list of single swaps that make it up. */
function supplySwaps() {
  const { rates } = g().legal;
  const gives = RESOURCES.flatMap((r) => (ui.give[r] % rates[r] === 0 ? Array(ui.give[r] / rates[r]).fill(r) : [null]));
  const wants = RESOURCES.flatMap((r) => Array(ui.want[r]).fill(r));
  if (!gives.length || gives.includes(null) || gives.length !== wants.length) return null;
  if (RESOURCES.some((r) => ui.want[r] > g().bank[r])) return null;
  return gives.map((give, i) => ({ type: 'supply', give, want: wants[i] }));
}

const SHEETS = {
  trade() {
    const me = mine();
    const { rates } = g().legal;
    const ready = total(ui.give) > 0 && total(ui.want) > 0;
    const counter = ui.counter;
    const swaps = counter ? null : supplySwaps();
    return sheet(counter ? 'Make a counter-offer' : 'Trade', `
      <div class="trade-grid"><section><h3>You give</h3>${RESOURCES.map((r) => stepper('give', r, ui.give[r], ui.want[r] ? 0 : me.hand[r])).join('')}</section>
      <section><h3>You get</h3>${RESOURCES.map((r) => stepper('want', r, ui.want[r], ui.give[r] ? 0 : 9)).join('')}</section></div>
      ${counter ? '' : `<p class="rates">Supply rates: ${RESOURCES.map((r) => `<span class="chip ${rates[r] < 4 ? 'good' : ''}">${rates[r]}${icon(r)}</span>`).join('')} for 1 of anything</p>`}
      <div class="buttons">${counter ? `<button class="btn gold" data-act="send-counter" data-key="go" ${ready ? '' : 'disabled'}>Send counter-offer</button>`
    : `<button class="btn ${swaps ? '' : 'gold'}" data-act="offer" data-key="go" ${ready ? '' : 'disabled'}>Offer to players</button><button class="btn ${swaps ? 'gold' : ''}" data-act="supply" data-key="supply" ${swaps ? '' : 'disabled'}>Trade with supply</button>`}</div>`);
  },
  discard() {
    const owes = g().legal.owes;
    const n = total(ui.pick);
    return sheet('A storm hits', `<p>You are holding more than 7 cards. Choose ${owes} to lose.</p>
      <div class="pick-row">${RESOURCES.filter((r) => mine().hand[r]).map((r) => stepper('pick', r, ui.pick[r], n < owes ? mine().hand[r] : ui.pick[r])).join('')}</div>
      <div class="buttons"><button class="btn gold" data-act="discard" data-key="go" ${n === owes ? '' : 'disabled'}>Discard ${n} of ${owes}</button></div>`, { close: false, cls: 'low' });
  },
  steal() {
    return sheet('Take a card from', `<div class="victims">${g().legal.victims.map((p) => `<button class="btn" data-act="steal" data-from="${p}">${seatDot(g().players[p].color)}${esc(g().players[p].name)}<small>${g().players[p].handSize} cards</small></button>`).join('')}</div>`, { close: false, cls: 'low' });
  },
  card() {
    const k = ui.confirm;
    const ready = g().legal.cards.includes(k);
    const stock = Math.min(2, total(g().bank));
    const why = k === 'relic' ? 'It already counts towards your light, and only you can see it.'
      : !myTurn() ? 'You can play it on your turn.' : g().cardPlayed ? 'You have already played a card this turn.'
        : mine().cards.every((c) => c.kind !== k || c.turn >= g().turn) ? 'You bought it this turn. You can play it from your next turn.' : 'You cannot play it right now.';
    let extra = '';
    let ok = ready;
    if (ready && k === 'salvage') {
      const n = total(ui.pick);
      extra = `<div class="pick-row">${RESOURCES.map((r) => stepper('pick', r, ui.pick[r], n < stock ? g().bank[r] : ui.pick[r])).join('')}</div>`;
      ok = n === stock;
    }
    if (ready && k === 'levy') {
      extra = `<div class="pick-row">${RESOURCES.map((r) => `<button class="res-choice ${ui.levy === r ? 'on' : ''}" data-act="levy" data-res="${r}" data-key="levy-${r}">${icon(r, 'big')}<small>${RES_INFO[r].name}</small></button>`).join('')}</div>`;
      ok = !!ui.levy;
    }
    return sheet(CARDS[k].name, `<div class="card-face ${k}">${icon(k)}<p>${CARDS[k].text}</p></div>${extra}
      <div class="buttons">${ready ? `<button class="btn gold" data-act="play-card" data-key="go" ${ok ? '' : 'disabled'}>Play card</button>` : `<p class="muted">${why}</p>`}</div>`);
  },
  menu() {
    const host = room.me === room.host;
    const others = room.seats.map((s, i) => ({ ...s, i })).filter((s) => !s.bot && s.i !== room.me);
    return sheet('Menu', `<p>Game code <b class="code">${room.code}</b>. The game is saved, so you can leave and come back.</p>
      ${host && others.length ? `<h3>Players</h3><ul class="seat-list">${others.map((s) => `<li>${seatDot(s.color)}<b>${esc(s.name)}</b><span>${s.away ? 'Bot is playing' : s.online ? 'Connected' : 'Disconnected'}</span>
        <button class="btn small" data-act="away" data-seat="${s.i}" data-on="${s.away ? '' : '1'}">${s.away ? 'Give seat back' : 'Let a bot play'}</button></li>`).join('')}</ul><p class="muted">They take over again as soon as they make a move or reconnect.</p>` : ''}
      <div class="buttons"><button class="btn" data-act="home">Leave to home screen</button></div>`);
  },
  over() {
    const v = g();
    const rank = v.players.map((p, i) => ({ ...p, i })).sort((a, b) => (b.i === v.winner) - (a.i === v.winner) || b.light - a.light);
    const most = Math.max(1, ...Object.values(v.rolls));
    return sheet(v.winner === v.me ? 'You win!' : `${esc(v.players[v.winner].name)} wins`, `
      <ol class="ranks">${rank.map((p) => `<li style="--p:${PLAYER_COLORS[p.color].main}"><svg viewBox="-22 -54 44 68" aria-hidden="true">${pieceArt(p.i === v.winner ? 'lighthouse' : 'beacon', p.color)}</svg><b>${esc(p.name)}</b>
        <span>${p.gained} cards gathered, ${p.stolen} taken, ${p.cards.filter((c) => c.kind === 'relic').length} relics</span><strong>${icon('light')}${p.light}</strong></li>`).join('')}</ol>
      <h3>How the dice fell</h3><div class="histogram">${Array.from({ length: 11 }, (_, i) => i + 2).map((n) => `<div><small>${v.rolls[n] || 0}</small><i style="height:${((v.rolls[n] || 0) / most) * 70}px"></i><b>${n}</b></div>`).join('')}</div>
      <div class="buttons">${room.me === room.host ? '<button class="btn gold" data-act="again">Play again</button>' : '<p class="muted">The host can start another game.</p>'}<button class="btn" data-act="home">Leave</button></div>`);
  },
  help() {
    const build = (kind, name, note, cost) => `<li>${icon(kind, 'big')}<div><b>${name}</b><small>${note}</small></div><i class="cost">${costRow(cost)}</i></li>`;
    return sheet('How to play', `<div class="help">
      <p>Be the first to reach the light target on your own turn. The usual target is 10.</p>
      <h3>Setting up</h3><p>Everyone places a beacon and a causeway, going round the table and then back again. Your second beacon gives you one card from each tile it touches.</p>
      <h3>On your turn</h3>
      <p><b>1. Roll.</b> Every tile showing that number produces. Each beacon beside it earns 1 card and each lighthouse earns 2. More dots under a number means it comes up more often.</p>
      <p><b>2. Trade.</b> Swap with other players, or with the supply at 4 for 1. A building on a harbour improves that to 3 for 1, or 2 for 1 for the resource shown.</p>
      <p><b>3. Build</b> as much as you can afford, then end your turn.</p>
      <h3>What you can build</h3><ul class="costs" style="color:#ff9f1c">
        ${build('causeway', 'Causeway', 'Extends your network. Dashed ferry lines count too.', COSTS.causeway)}
        ${build('beacon', 'Beacon: 1 light', 'Must join your causeways and be at least two steps from any other building.', COSTS.beacon)}
        ${build('lighthouse', 'Lighthouse: 2 light', 'Replaces one of your beacons.', COSTS.lighthouse)}
        ${build('cards', 'Reach card', 'Drawn at random. Play one a turn, starting the turn after you buy it.', COSTS.card)}</ul>
      <h3>Rolling a 7</h3><p>Nobody gathers. Anyone holding more than 7 cards loses half of them. Then the roller moves the fog, which stops a tile producing, and takes a random card from someone beside it.</p>
      <h3>Titles, worth 2 light each</h3><p><b>Long Light:</b> the longest unbroken run of causeways, 5 or more. <b>Storm Warden:</b> the most Fog Wardens played, 3 or more. Someone has to beat you, not just match you, to take one.</p>
      <h3>Reach cards</h3><ul class="card-list">${Object.entries(CARDS).map(([k, c]) => `<li>${icon(k, 'big')}<div><b>${c.name}</b><small>${c.text}</small></div></li>`).join('')}</ul></div>`);
  },
};

function paintSheet() {
  const v = room?.game;
  if (v && !ui.rolling) {
    if (v.legal.owes && ui.sheet !== 'discard') return openSheet('discard');
    if (!v.legal.owes && ui.sheet === 'discard') ui.sheet = null;
    if (v.phase === 'steal' && myTurn() && ui.sheet !== 'steal') return openSheet('steal');
    if (ui.sheet === 'steal' && !(v.phase === 'steal' && myTurn())) ui.sheet = null;
    if (ui.sheet === 'trade' && !(ui.counter ? v.trade : v.legal.can.trade)) ui.sheet = null;
  }
  if (!v && !['help', null].includes(ui.sheet)) ui.sheet = null;
  paint(sheetRoot, ui.sheet ? SHEETS[ui.sheet]() : '');
}

// ---------------------------------------------------------------- updates and animation

let queue = Promise.resolve();
let latest = 0;

function receive(message) {
  const before = room?.game;
  const after = message.game;
  const fresh = after && before && after.seq === before.seq + 1;
  if (after) latest = after.seq;
  if (!after) {
    const wasPlaying = screen === 'table';
    room = message;
    if (wasPlaying) { app.innerHTML = ''; board = null; ui.sheet = null; ui.dice = null; }
    renderLobby();
    paintSheet();
    return;
  }
  const rolled = fresh && after.events.find((e) => e.kind === 'roll');
  if (rolled) {
    // Hold the new state back until the dice have landed.
    queue = queue.then(() => rollThen(message, rolled));
  } else queue = queue.then(() => show(message, before, fresh));
  queue = queue.catch((e) => console.error(e));
}

async function rollThen(message, rolled) {
  const old = room;
  if (reduced || document.hidden || latest > message.game.seq + 1) { show(message, old.game, true); return; }
  ui.rolling = true;
  play('roll');
  const face = () => 1 + Math.floor(Math.random() * 6);
  for (let i = 0; i < 7; i++) {
    ui.dice = [face(), face()];
    paintDice();
    await wait(75);
  }
  ui.dice = null;
  ui.rolling = false;
  show(message, old.game, true);
  board.flashNumber(message.game, rolled.dice[0] + rolled.dice[1]);
}

function show(message, before, fresh) {
  const turnBefore = room?.game?.current;
  room = message;
  renderTable();
  const v = g();
  if (!fresh) {
    if (v.phase === 'over' && !ui.sheet) openSheet('over');
    return;
  }
  for (const e of v.events) animate(e, v);
  if (v.current === v.me && turnBefore !== v.me && v.phase !== 'over') play('turn');
}

function animate(e, v) {
  switch (e.kind) {
    case 'gain': fly(e.res, board.tilePoint(e.tile), e.p, e.n); if (e.p === v.me) play('gain'); break;
    case 'build': play(e.what); break;
    case 'fog': play('fog'); break;
    case 'tide': board.flashTiles(e.tiles); break;
    case 'reveal': board.flashTiles([e.tile]); break;
    case 'steal':
      fly(e.res || 'hand', panelPoint(e.from), e.p, 1);
      if (e.from === v.me) toast(`${v.players[e.p].name} took 1 ${e.res} from you.`);
      if (e.p === v.me) toast(`You took 1 ${e.res} from ${v.players[e.from].name}.`);
      break;
    case 'levy': fly(e.res, panelPoint(e.from), e.p, Math.min(e.n, 4)); break;
    case 'card': play('card'); if (e.p !== v.me) toast(`${v.players[e.p].name} plays ${CARDS[e.card].name}`); break;
    case 'buy': play('card'); if (e.p === v.me) toast(`You drew ${CARDS[e.card].name}.`); break;
    case 'offer': if (e.p !== v.me) play('offer'); break;
    case 'deal': case 'supply': play('deal'); break;
    case 'title': play('title'); toast(`${e.p === v.me ? 'You are' : `${v.players[e.p].name} is`} now the holder of ${e.title === 'longest' ? 'the Long Light' : 'Storm Warden'}.`); break;
    case 'win': play('win'); lanterns(); setTimeout(() => { if (g()?.phase === 'over') openSheet('over'); }, 1500); break;
  }
}

function panelPoint(p) {
  const r = $(`[data-player="${p}"]`)?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: 0 };
}

function fly(res, from, p, n) {
  if (reduced || document.hidden) return;
  const slot = p === g().me ? $(`.res[data-res="${res}"]`)?.getBoundingClientRect() : null;
  const to = slot ? { x: slot.left + slot.width / 2, y: slot.top + slot.height / 2 } : panelPoint(p);
  for (let i = 0; i < n; i++) {
    const el = document.createElement('div');
    el.className = 'flyer';
    el.innerHTML = icon(res);
    $('#fx').append(el);
    const mx = (from.x + to.x) / 2 + (Math.random() - 0.5) * 80;
    const my = Math.min(from.y, to.y) - 40;
    el.animate([
      { transform: `translate(${from.x}px,${from.y}px) scale(.4)`, opacity: 0 },
      { transform: `translate(${from.x}px,${from.y - 18}px) scale(1.25)`, opacity: 1, offset: 0.25 },
      { transform: `translate(${mx}px,${my}px) scale(1.1)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${to.x}px,${to.y}px) scale(.6)`, opacity: 0.3 },
    ], { duration: 950, delay: i * 110, easing: 'ease-in-out', fill: 'backwards' }).onfinish = () => el.remove();
  }
}

function lanterns() {
  if (reduced) return;
  for (let i = 0; i < 40; i++) {
    const el = document.createElement('div');
    el.className = 'lantern';
    const x = Math.random() * innerWidth;
    const size = 0.5 + Math.random();
    $('#fx').append(el);
    el.animate([
      { transform: `translate(${x}px,${innerHeight + 40}px) scale(${size})`, opacity: 0 },
      { opacity: 1, offset: 0.15 },
      { transform: `translate(${x + (Math.random() - 0.5) * 200}px,-60px) scale(${size})`, opacity: 0.2 },
    ], { duration: 5000 + Math.random() * 4000, delay: Math.random() * 1800, fill: 'backwards' }).onfinish = () => el.remove();
  }
}

// ---------------------------------------------------------------- clicks

const actions = {
  async create() { enter(await post('create', { name: myName() })); },
  resume(d) { enter(resumable[d.i]); },
  help() { openSheet('help'); },
  close() { closeSheet(); },
  async leave() {
    const { token } = session;
    if (await lobbySend({ type: 'leave' })) { memory.drop(token); goHome(); }
  },
  home() { goHome(); },
  async copy() {
    const url = shareUrl();
    try { await navigator.clipboard.writeText(url); toast('Link copied.'); } catch { toast(`Share this link: ${url}`); }
  },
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

  roll: () => send({ type: 'roll' }),
  end() { ui.mode = null; return send({ type: 'end' }); },
  mode(d) { ui.mode = ui.mode === d.kind ? null : d.kind; renderTable(); },
  buy() { ui.mode = null; return send({ type: 'buy' }); },
  trade() { openSheet('trade', { give: blank(), want: blank(), counter: false, mode: null }); renderTable(); },
  step(d) {
    ui[d.group][d.res] += +d.d;
    paintSheet();
  },
  async offer() { if (await send({ type: 'offer', give: ui.give, want: ui.want })) closeSheet(); },
  async supply() {
    const swaps = supplySwaps();
    if (!swaps) return;
    closeSheet();
    for (const s of swaps) if (!await send(s)) break;
  },
  withdraw: () => send({ type: 'withdraw' }),
  deal: (d) => send({ type: 'deal', with: +d.with }),
  'reply-yes': () => send({ type: 'reply', answer: 'yes' }),
  'reply-no': () => send({ type: 'reply', answer: 'no' }),
  'reply-counter'() {
    const { give, want } = g().trade;
    const { hand } = mine();
    openSheet('trade', {
      counter: true, want: { ...give },
      give: Object.fromEntries(RESOURCES.map((r) => [r, Math.min(want[r], hand[r])])),
    });
  },
  async 'send-counter'() {
    // The server always reads offers from the point of view of whoever's turn it is.
    if (await send({ type: 'reply', answer: 'counter', give: ui.want, want: ui.give })) closeSheet();
  },
  discard: () => send({ type: 'discard', cards: ui.pick }),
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
  menu() { openSheet('menu'); },
  results() { openSheet('over'); },
  mute() { toggleMute(); paintTools(); },
  fit() { board.fit(); },
  side() { ui.side = !ui.side; $('.log')._seen = false; renderTable(); if (ui.side && innerWidth > 1100) $('#chat').focus(); },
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

document.addEventListener('change', (e) => {
  const k = e.target.dataset?.opt;
  if (k) lobbySend({ type: 'options', options: { [k]: e.target.checked } });
});

const forms = {
  async join() { enter(await post('join', { name: myName(), code: $('#code').value })); },
  seed: () => lobbySend({ type: 'reseed', seed: $('#seed').value }),
  async chat() {
    const input = $('#chat');
    if (input.value.trim() && await lobbySend({ type: 'chat', text: input.value })) input.value = '';
  },
};
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await forms[e.target.dataset.form]?.(); } catch (err) { toast(err.message); }
});

document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (ui.sheet && !['discard', 'steal'].includes(ui.sheet)) closeSheet();
  else if (ui.mode) { ui.mode = null; renderTable(); }
});

// ---------------------------------------------------------------- start

startSea($('#sea'));
fetch('api/info').then((r) => r.json()).then((d) => { info = d; if (screen === 'lobby') renderLobby(); }).catch(() => {});
try { session = JSON.parse(sessionStorage.getItem('lantern.session')); } catch { session = null; }
if (session) connect(); else refreshHome();
