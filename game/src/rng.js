// rng.js — deterministic random helpers for Senja Express: Canyon Courier.
// Pure math, no DOM, no three.js: safe to import from Node tests.
// mulberry32 is a small seeded PRNG; value noise + fbm give the canyon its shape.

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministic 2D hash -> [0,1). Same input, same output, every run.
export function hash2(ix, iz, seed) {
  let h = (ix * 374761393 + iz * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

export function smooth01(t) {
  const c = t < 0 ? 0 : t > 1 ? 1 : t;
  return c * c * (3 - 2 * c);
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }

// Smooth value noise in 2D, seeded. Returns roughly [-1, 1].
export function valueNoise2(x, z, seed) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const sx = smooth01(fx), sz = smooth01(fz);
  const a = hash2(ix, iz, seed) * 2 - 1;
  const b = hash2(ix + 1, iz, seed) * 2 - 1;
  const c = hash2(ix, iz + 1, seed) * 2 - 1;
  const d = hash2(ix + 1, iz + 1, seed) * 2 - 1;
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sz);
}

// Fractal brownian motion: 4 octaves of value noise.
export function fbm2(x, z, seed) {
  let v = 0, amp = 0.5, freq = 1, total = 0;
  for (let i = 0; i < 4; i++) {
    v += amp * valueNoise2(x * freq, z * freq, seed + i * 101);
    total += amp;
    amp *= 0.5; freq *= 2.03;
  }
  return v / total;
}
