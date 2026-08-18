// Seeded value-noise + fBm used for terrain generation.
// Deterministic per seed so every world is reproducible.
const Noise = (() => {
  let perm = new Uint8Array(512);

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function setSeed(seed) {
    const rand = mulberry32(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = p[i]; p[i] = p[j]; p[j] = t;
    }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  }

  function fade(t) { return t * t * t * (t * (t * 6 - 15) + 10); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  function hash(ix, iy, iz) {
    const n = (ix * 374761393 + iy * 668265263 + iz * 1443487703) | 0;
    let h = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function noise3(x, y, z) {
    const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
    const x1 = x0 + 1, y1 = y0 + 1, z1 = z0 + 1;
    const fx = fade(x - x0), fy = fade(y - y0), fz = fade(z - z0);
    const c000 = hash(x0, y0, z0), c100 = hash(x1, y0, z0);
    const c010 = hash(x0, y1, z0), c110 = hash(x1, y1, z0);
    const c001 = hash(x0, y0, z1), c101 = hash(x1, y0, z1);
    const c011 = hash(x0, y1, z1), c111 = hash(x1, y1, z1);
    const x00 = lerp(c000, c100, fx), x10 = lerp(c010, c110, fx);
    const x01 = lerp(c001, c101, fx), x11 = lerp(c011, c111, fx);
    const y0v = lerp(x00, x10, fy), y1v = lerp(x01, x11, fy);
    return lerp(y0v, y1v, fz);
  }

  function noise2(x, y) {
    return noise3(x, y, 0);
  }

  function fbm2(x, y, octaves, lacunarity, gain) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise2(x * freq, y * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  function fbm3(x, y, z, octaves, lacunarity, gain) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise3(x * freq, y * freq, z * freq);
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  return { setSeed, noise2, noise3, fbm2, fbm3 };
})();
