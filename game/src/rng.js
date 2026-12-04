// Deterministic randomness: mulberry32 seeded from the URL, so ?seed=7 always flies the same
// sector. Nothing here reads the clock.

export function createRandom(seed) {
  let state = (seed >>> 0) || 0x9e3779b9;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  /** A float in [low, high). */
  next.between = (low, high) => low + next() * (high - low);
  /** An integer in [low, high], both ends included. */
  next.int = (low, high) => Math.floor(low + next() * (high - low + 1));
  /** One element of a list. */
  next.pick = (list) => list[Math.floor(next() * list.length)];
  return next;
}

/** Shuffles a copy of `list` with the seeded generator (Fisher-Yates). */
export function shuffle(random, list) {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Distance between two points. */
export const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
