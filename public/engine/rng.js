// Small seedable random generator (mulberry32) whose whole state is one integer,
// so a saved game carries on with exactly the same luck.

export function hashSeed(text) {
  let h = 2166136261;
  for (const ch of String(text)) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Next float in [0, 1). `holder.rng` is the generator state. */
export function next(holder) {
  holder.rng = (holder.rng + 0x6d2b79f5) >>> 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const randInt = (holder, n) => Math.floor(next(holder) * n);
export const pick = (holder, list) => list[randInt(holder, list.length)];

export function shuffle(holder, list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(holder, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
