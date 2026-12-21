// Original icon set, drawn on a 24x24 grid.

export const RES_INFO = {
  driftwood: { name: 'Driftwood', from: 'Mangrove', color: '#d99a5b' },
  coral: { name: 'Coral', from: 'Reef', color: '#ff8a73' },
  kelp: { name: 'Kelp', from: 'Kelp beds', color: '#a9d94f' },
  glowcap: { name: 'Glowcap', from: 'Marsh', color: '#ffd35c' },
  basalt: { name: 'Basalt', from: 'Crags', color: '#a9bbd3' },
  barren: { name: 'Salt flats', from: 'Salt flats', color: '#e2d3ab' },
};

const SHAPES = {
  driftwood: `
    <path d="M3.2 14.6 15.9 5.4l4.3 5.9L7.5 20.5z" fill="#a8693a"/>
    <path d="m5 15.6 11.6-8.4M6.6 17.8l11.6-8.4" stroke="#7c4824" stroke-width="1.1" stroke-linecap="round"/>
    <path d="M11 9 9.7 4.6" stroke="#a8693a" stroke-width="2.2" stroke-linecap="round"/>
    <ellipse cx="5.4" cy="17.6" rx="2.9" ry="3.7" transform="rotate(-36 5.4 17.6)" fill="#f0c48d"/>
    <ellipse cx="5.4" cy="17.6" rx="1.4" ry="1.9" transform="rotate(-36 5.4 17.6)" fill="none" stroke="#b97b45" stroke-width=".9"/>`,
  coral: `
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="M12 21v-8M12 16.5 7.4 12V7.6M7.4 12 4 10.4M12 13l4.6-3.6V4.8M16.6 9.4l3.5-.8M12 13V6" stroke="#b93f3c" stroke-width="4"/>
      <path d="M12 21v-8M12 16.5 7.4 12V7.6M7.4 12 4 10.4M12 13l4.6-3.6V4.8M16.6 9.4l3.5-.8M12 13V6" stroke="#ff8a73" stroke-width="2.4"/>
    </g>`,
  kelp: `
    <g fill="none" stroke-linecap="round">
      <path d="M12 21.5c-3-4 3-6.200 0-10.200s2.200-5.600.4-8.800" stroke="#4e7f1f" stroke-width="2"/>
    </g>
    <path d="M12 18.500c-4.500.8-7-1-7.800-4 3.600-.5 6.300.7 7.800 4z" fill="#8cc63c"/>
    <path d="M12.600 15c4.300.6 6.700-1.400 7.200-4.400-3.500-.3-6.100 1.200-7.200 4.400z" fill="#a9d94f"/>
    <path d="M11.600 10.600C8 10.700 6 8.700 5.800 6c3-.1 5.100 1.500 5.800 4.600z" fill="#a9d94f"/>
    <path d="M12.900 8c3 .2 4.900-1.400 5.100-3.900-2.600 0-4.400 1.300-5.100 3.900z" fill="#8cc63c"/>`,
  glowcap: `
    <path d="M9.700 12.500h4.600l.9 7.300c.2 1.300-6.600 1.300-6.400 0z" fill="#f7ecd2"/>
    <path d="M12.500 12.500h1.800l.9 7.300c.1.700-1.500 1-3 1z" fill="#d9c7a0"/>
    <path d="M2.600 12.800C2.600 7 6.800 3 12 3s9.400 4 9.400 9.800c0 1.700-18.800 1.700-18.800 0z" fill="#f7b52c"/>
    <path d="M4.400 10.600C5.200 6.700 8.200 4.400 12 4.400" stroke="#ffe9a8" stroke-width="1.300" fill="none" stroke-linecap="round"/>
    <circle cx="9" cy="8.600" r="1.500" fill="#fff3c9"/><circle cx="14.800" cy="7.300" r="1.200" fill="#fff3c9"/><circle cx="16.800" cy="10.800" r="1.200" fill="#fff3c9"/>`,
  basalt: `
    <path d="m8 8.500 3.800-2.200 3.800 2.200V21H8z" fill="#5d7090"/><path d="m8 8.500 3.800-2.200 3.800 2.200-3.800 2.200z" fill="#c5d3e6"/><path d="M11.800 10.700 15.600 8.500V21h-3.800z" fill="#435370"/>
    <path d="m3 13.500 3.400-2 3.400 2V21H3z" fill="#6d82a4"/><path d="m3 13.500 3.400-2 3.400 2-3.400 2z" fill="#d7e2f0"/><path d="m6.400 15.500 3.400-2V21H6.400z" fill="#4e6080"/>
    <path d="m13.800 15 3.500-2 3.500 2v6h-7z" fill="#7a90b3"/><path d="m13.800 15 3.500-2 3.500 2-3.500 2z" fill="#e3ecf7"/><path d="m17.300 17 3.500-2v6h-3.500z" fill="#566a8c"/>`,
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
  causeway: `
    <path d="m2.500 16.500 19-9v4l-19 9z" fill="currentColor"/><path d="m2.500 16.500 19-9" stroke="#fff" stroke-opacity=".6" stroke-width="1.200"/>
    <path d="m7 14.500v3.900M12 12v4M17 9.700v3.900" stroke="#0b1826" stroke-opacity=".5" stroke-width="1.200"/>`,
  beacon: `
    <path d="M6.500 20.500 8 11h8l1.500 9.500z" fill="currentColor"/><path d="M6 11h12l-1.200-2.500H7.200z" fill="currentColor"/><path d="M12 11h4l1.500 9.500H12z" fill="#0b1826" fill-opacity=".22"/>
    <path d="M12 1.800c2.600 2.600 3 4.700 0 6.700-3-2-2.600-4.100 0-6.700z" fill="#ffd35c"/>`,
  lighthouse: `
    <path d="M7 21.500 9 9h6l2 12.500z" fill="currentColor"/><path d="m8.300 13.500 7.400 0 .5 3.200H7.800z" fill="#fff" fill-opacity=".75"/><path d="M12 9h3l2 12.500h-5z" fill="#0b1826" fill-opacity=".2"/>
    <path d="M9 5.200h6V9H9z" fill="#ffe08a"/><path d="M8.300 5.200 12 2l3.700 3.200zM8 8.600h8v1H8z" fill="currentColor"/><path d="M8 6.800 2 5v4.200zM16 6.800 22 5v4.200z" fill="#ffd35c" fill-opacity=".55"/>`,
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
  close: `<path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.200" stroke-linecap="round"/>`,
  shuffle: `<path d="M3 7h3.500c5 0 6 10 11 10H21M3 17h3.500c1.800 0 3-1.300 4-3M13.500 10c1-1.700 2.200-3 4-3H21M18.500 4.500 21 7l-2.500 2.500M18.500 14.500 21 17l-2.500 2.500" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
};

export const shape = (name) => SHAPES[name] || '';
export const icon = (name, cls = '') =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${shape(name)}</svg>`;
