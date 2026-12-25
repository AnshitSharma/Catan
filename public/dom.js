// Small helpers for the page, and the player's own settings.

export const $ = (sel, root = document) => root.querySelector(sel);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });

/** Replace markup only when it changed, so buttons are never swapped out mid-click. */
export function paint(el, html) {
  if (!el || el._html === html) return false;
  const focus = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  el._html = html;
  el.innerHTML = html;
  if (focus) el.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  return true;
}

/** Like paint, but changes only the parts that differ. What is already on screen stays there, so nothing flashes or scrolls away. */
export function refresh(el, html) {
  if (!el || el._html === html) return false;
  el._html = html;
  const next = document.createElement('template');
  next.innerHTML = html;
  match(el, next.content);
  return true;
}
// A button that now does something else is a new button, so a tap can't land on a different action.
const same = (a, b) => a.nodeName === b.nodeName && a.dataset?.key === b.dataset?.key && a.dataset?.act === b.dataset?.act;
function match(old, next) {
  const [was, now] = [[...old.childNodes], [...next.childNodes]];
  now.forEach((b, i) => {
    const a = was[i];
    if (!a) { old.append(b); return; }
    if (!same(a, b)) { a.replaceWith(b); return; }
    if (a.nodeType !== Node.ELEMENT_NODE) { if (a.data !== b.data) a.data = b.data; return; }
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
    for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    if (a.type === 'checkbox') a.checked = b.hasAttribute('checked');
    match(a, b);
  });
  was.slice(now.length).forEach((a) => a.remove());
}

let toastTimer;
export function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 3400);
}

const stored = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
export const settings = { tips: true, motion: true, ...stored('lantern.settings', {}) };
export const seenTips = new Set(stored('lantern.tips', []));

export function setSetting(key, value) {
  settings[key] = value;
  if (key === 'tips' && value) { seenTips.clear(); localStorage.removeItem('lantern.tips'); }
  localStorage.setItem('lantern.settings', JSON.stringify(settings));
  applyMotion();
}
export function markTip(id) {
  seenTips.add(id);
  localStorage.setItem('lantern.tips', JSON.stringify([...seenTips]));
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** True when things should appear in place instead of moving. */
export const still = () => calm.matches || !settings.motion;
const applyMotion = () => document.documentElement.classList.toggle('still', still());
calm.addEventListener('change', applyMotion);
applyMotion();
