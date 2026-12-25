// Original icon set, drawn on a 24x24 grid. The five resources fill the whole grid and carry a dark
// outline, so they read at any size and look the same on cards, prices and the board.

/** What players see for each resource. The ids stay as they are in saved games. */
export const RES_INFO = {
  wood: { name: 'Wood', from: 'Forest' },
  clay: { name: 'Brick', from: 'Hills' },
  herbs: { name: 'Wool', from: 'Pasture' },
  grain: { name: 'Hay', from: 'Hay field' },
  stone: { name: 'Stone', from: 'Mountains' },
  barren: { name: 'Desert', from: 'Desert' },
};

const log = (x, y) => `<path d="M${x} ${y}l8.200-4.400" stroke="#4f2a10" stroke-width="8.400" stroke-linecap="round"/><path d="M${x} ${y}l8.200-4.400" stroke="#a5652f" stroke-width="6.600" stroke-linecap="round"/>
    <circle cx="${x}" cy="${y}" r="3.700" fill="#f1c88f" stroke="#4f2a10" stroke-width=".9"/><circle cx="${x}" cy="${y}" r="1.500" fill="none" stroke="#b9793f" stroke-width=".9"/>`;
const brick = (x, y) => `<rect x="${x}" y="${y}" width="10.600" height="6.800" rx="1" fill="#c9502f" stroke="#64200f" stroke-width="1"/><path d="M${x + 1.300} ${y + 1.700}h8" stroke="#f0906d" stroke-width="1.500" stroke-linecap="round"/>`;
const FLEECE = '<circle cx="10" cy="10" r="4.200"/><circle cx="14.500" cy="8.300" r="4.300"/><circle cx="18.600" cy="11" r="3.900"/><circle cx="17" cy="14.800" r="3.900"/><circle cx="11" cy="14.800" r="4"/>';

const SHAPES = {
  wood: `${log(11.900, 18.600)}${log(4.700, 18.600)}${log(8.300, 11.900)}`,
  clay: `${brick(1, 13.700)}${brick(12.300, 13.700)}${brick(6.700, 6.100)}`,
  herbs: `
    <path d="M10.500 17v5M17 17v5" stroke="#3a322c" stroke-width="2.300" stroke-linecap="round"/>
    <g fill="#5d554c" stroke="#5d554c" stroke-width="1.900">${FLEECE}</g><g fill="#fffdf6">${FLEECE}<circle cx="14" cy="12" r="4.500"/></g>
    <path d="M11 13.700q1.700 1.500 3.300 0M15.300 10.200q1.500 1.400 3 0" stroke="#cfc6b6" stroke-width="1" fill="none" stroke-linecap="round"/>
    <ellipse cx="5.300" cy="11.600" rx="3.300" ry="4.200" transform="rotate(24 5.300 11.600)" fill="#3a322c"/><path d="M7 7.600l3-.6-1.700 2.700z" fill="#3a322c"/><circle cx="4.900" cy="10.600" r=".85" fill="#fff"/>`,
  grain: `
    <path d="M3.200 5.500 6.600 3l2.200 1.300L12 1.800l3.200 2.500L17.400 3l3.400 2.500L15.300 13l5 9H3.700l5-9z" fill="#f6bd36" stroke="#7d4e0a" stroke-width="1.100" stroke-linejoin="round"/>
    <path d="M6.400 5.800l4 6M12 4.500v7.300M17.600 5.800l-4 6M10.300 15.200l-3 5M12 15.200v5.200M13.700 15.200l3 5" stroke="#c07f14" stroke-width="1.200" stroke-linecap="round"/>
    <rect x="7.600" y="11.700" width="8.800" height="2.900" rx="1.400" fill="#b5442a" stroke="#64200f" stroke-width=".9"/>`,
  stone: `
    <path d="M1.500 18.500 4 11.200l6-7 6.300 1.600 5.200 6.700 1 6.500-3.300 3H4z" fill="#8492a6" stroke="#38424f" stroke-width="1.100" stroke-linejoin="round"/>
    <path d="M10 4.200l6.300 1.600-3.100 5.700-5.700.8L4 11.200z" fill="#c9d2de"/><path d="M13.200 11.500l3.100-5.700 5.200 6.700-3 3.300z" fill="#a3afc0"/><path d="M13.200 11.500l5.300 4.300.7 6H11z" fill="#6b788c"/>`,
  any: `
    <circle cx="12" cy="12" r="8.500" fill="none" stroke="#5b4322" stroke-width="2"/>
    <path d="M12 3.500v17M3.500 12h17M6 6l12 12M18 6 6 18" stroke="#5b4322" stroke-width="1.300"/><circle cx="12" cy="12" r="2.400" fill="#5b4322"/>`,
  warden: `
    <path d="M12 2.500 20 5.500v6c0 5-3.300 8.500-8 10-4.700-1.500-8-5-8-10v-6z" fill="#3f6fae"/><path d="M12 2.500v19c-4.700-1.500-8-5-8-10v-6z" fill="#5a8fd2"/>
    <path d="M9.200 9.500h5.600v6H9.200z" fill="#ffd35c"/><path d="M8.400 9.500h7.200M8.400 15.500h7.200M10 7.600h4" stroke="#fff3d1" stroke-width="1.300" stroke-linecap="round"/>`,
  crew: `
    <path d="m2.500 17.500 19-6v3l-19 6z" fill="#a8693a"/><path d="m2.500 17.500 19-6" stroke="#e5b27a" stroke-width="1.200"/>
    <path d="m9.500 13 5.300-7.600" stroke="#7c4824" stroke-width="2.200" stroke-linecap="round"/><path d="m11.500 3.300 6 4.200 1.400-2-6-4.200z" fill="#c9d5e6"/>`,
  salvage: `
    <path d="M3 11h18v8.500H3z" fill="#96592e"/><path d="M3 11c0-3.800 2.500-6 6-6h6c3.500 0 6 2.200 6 6z" fill="#b8733f"/><path d="M3 11h18" stroke="#ffd35c" stroke-width="1.600"/>
    <path d="M10.200 9.500h3.600v4.600h-3.600z" fill="#ffd35c"/><circle cx="12" cy="11.700" r=".9" fill="#5b3514"/>`,
  levy: `
    <ellipse cx="12" cy="18" rx="8" ry="3" fill="#b27a16"/><ellipse cx="12" cy="16.500" rx="8" ry="3" fill="#f2b632"/><ellipse cx="12" cy="13.500" rx="8" ry="3" fill="#b27a16"/>
    <ellipse cx="12" cy="12" rx="8" ry="3" fill="#f2b632"/><ellipse cx="12" cy="9" rx="8" ry="3" fill="#b27a16"/><ellipse cx="12" cy="7.500" rx="8" ry="3" fill="#ffd35c"/><ellipse cx="12" cy="7.500" rx="4" ry="1.300" fill="#f2b632"/>`,
  relic: `
    <path d="M12 2.500 14.700 9l6.800.6-5.200 4.500 1.600 6.700-5.900-3.600-5.900 3.600 1.600-6.700L2.500 9.600 9.300 9z" fill="#b98cff"/><path d="M12 2.500v14.700l-5.900 3.600 1.600-6.700L2.500 9.600 9.300 9z" fill="#d6baff"/><circle cx="12" cy="11.800" r="2.100" fill="#fff3d1"/>`,
  road: `
    <path d="m2.500 16.500 19-9v4l-19 9z" fill="currentColor"/><path d="m2.500 16.500 19-9" stroke="#fff" stroke-opacity=".6" stroke-width="1.200"/>
    <path d="m7 14.500v3.900M12 12v4M17 9.700v3.900" stroke="#0b1826" stroke-opacity=".5" stroke-width="1.200"/>`,
  run: `<path d="M3 18.500c4.500 0 4.500-6 9-6s4.500-6 9-6" fill="none" stroke="currentColor" stroke-width="3.600" stroke-linecap="round" stroke-dasharray="4.600 5"/>`,
  light: `
    <path d="M12 2c4.800 4.700 6.500 7.500 6.500 11.300 0 4.400-2.900 7.700-6.500 7.700s-6.500-3.300-6.500-7.700C5.500 9.500 7.200 6.700 12 2z" fill="#ffb636"/><path d="M12 9c2.300 2.500 3.200 4 3.200 6 0 2.300-1.400 4-3.200 4s-3.200-1.700-3.200-4c0-2 .9-3.500 3.200-6z" fill="#fff0c2"/>`,
  hand: `
    <rect x="4" y="5" width="10" height="14" rx="1.800" fill="#6f8bab" transform="rotate(-10 9 12)"/><rect x="9" y="5" width="10" height="14" rx="1.800" fill="#dbe7f5" transform="rotate(8 14 12)"/>`,
  cards: `
    <rect x="4" y="5" width="10" height="14" rx="1.800" fill="#7d5bb8" transform="rotate(-10 9 12)"/><rect x="9" y="5" width="10" height="14" rx="1.800" fill="#c9abff" transform="rotate(8 14 12)"/>`,
  dice: `
    <rect x="3" y="3" width="18" height="18" rx="4.500" fill="#fff6df"/><g fill="#22384f"><circle cx="8" cy="8" r="1.700"/><circle cx="16" cy="8" r="1.700"/><circle cx="12" cy="12" r="1.700"/><circle cx="8" cy="16" r="1.700"/><circle cx="16" cy="16" r="1.700"/></g>`,
  trade: `<path d="M4 8.500h13M13.500 4.500l4 4-4 4M20 15.500H7M10.500 11.500l-4 4 4 4" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`,
  end: `<path d="M5 5v14M9.500 12H20M15.500 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`,
  help: `<path d="M8.700 8.800a3.400 3.400 0 1 1 4.900 3c-1.100.6-1.600 1.200-1.600 2.400" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/><circle cx="12" cy="18" r="1.400" fill="currentColor"/>`,
  sound: `<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="M15.300 9a4.300 4.300 0 0 1 0 6M17.800 6.500a7.800 7.800 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round"/>`,
  muted: `<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500z" fill="currentColor"/><path d="m15.500 9.500 5 5M20.500 9.500l-5 5" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round"/>`,
  log: `<path d="M5 6.500h14M5 12h14M5 17.500h9" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>`,
  menu: `<circle cx="5.500" cy="12" r="1.800" fill="currentColor"/><circle cx="12" cy="12" r="1.800" fill="currentColor"/><circle cx="18.500" cy="12" r="1.800" fill="currentColor"/>`,
  fit: `<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`,
  share: `<path d="M12 14.500V3.500M8 7l4-3.800L16 7M7 11H5v10h14V11h-2" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/>`,
  qr: `<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 14h2.500v2.500H14zM17.500 17.500H20V20h-2.500z" fill="currentColor"/>`,
  check: `<path d="m5 12.500 4.500 4.500L19 7.500" fill="none" stroke="currentColor" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round"/>`,
  close: `<path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>`,
  shuffle: `<path d="M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.800 0 3-1.300 4-3M13.500 10c1-1.700 2.200-3 4-3H21M18.500 4.500 21 7l-2.500 2.500M18.500 14.500 21 17l-2.500 2.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
};

export const shape = (name) => SHAPES[name] || '';
export const icon = (name, cls = '') =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${shape(name)}</svg>`;
