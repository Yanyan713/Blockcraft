// Chunk-based voxel world: terrain generation, meshing (with baked
// per-face lighting + Minecraft-style ambient occlusion), block editing.

const CHUNK_SIZE = 16;
const WORLD_H = 64;
const SEA_LEVEL = 24;
const SNOW_LEVEL = 54;

const BIOME = { OCEAN: 0, BEACH: 1, PLAINS: 2, FOREST: 3, DESERT: 4, SNOW: 5, MOUNTAIN: 6 };

const FACE_BASE = [0.8, 0.8, 1.0, 0.5, 0.8, 0.8];

// dir, corners (relative vertex offsets, CCW viewed from outside), in-plane axes for AO
const FACES = [
  { dir: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], a: [0, 1, 0], b: [0, 0, 1] },
  { dir: [-1, 0, 0], corners: [[0, 0, 1], [0, 1, 1], [0, 1, 0], [0, 0, 0]], a: [0, 1, 0], b: [0, 0, 1] },
  { dir: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], a: [1, 0, 0], b: [0, 0, 1] },
  { dir: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], a: [1, 0, 0], b: [0, 0, 1] },
  { dir: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], a: [1, 0, 0], b: [0, 1, 0] },
  { dir: [0, 0, -1], corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]], a: [1, 0, 0], b: [0, 1, 0] },
];

function tileForFace(id, faceIdx) {
  const def = BLOCKS[id];
  if (!def) return Tile.stone;
  // top(+Y)=def[0], bottom(-Y)=def[2], sides=def[1]
  if (faceIdx === 2) return def.tile[0];
  if (faceIdx === 3) return def.tile[2];
  return def.tile[1];
}

class World {
  constructor(seed, renderDist) {
    this.seed = seed;
    this.renderDist = renderDist;
    this.chunks = new Map();
    this.remeshQueue = new Set();
    this.group = new THREE.Group();

    this.terrainMat = new THREE.MeshBasicMaterial({ vertexColors: true, map: TEXTURES.texture });
    this.waterMat = new THREE.MeshBasicMaterial({
      vertexColors: true, map: TEXTURES.texture, transparent: true, opacity: 0.72,
      side: THREE.FrontSide, depthWrite: true,
    });
    this.lavaMat = new THREE.MeshBasicMaterial({
      vertexColors: true, map: TEXTURES.texture, transparent: true, opacity: 0.95,
      side: THREE.FrontSide, depthWrite: true,
    });
    this.iceMat = new THREE.MeshBasicMaterial({
      vertexColors: true, map: TEXTURES.texture, transparent: true, opacity: 0.62,
      side: THREE.FrontSide, depthWrite: true,
    });

    Noise.setSeed(seed);
  }

  key(cx, cz) { return cx + "," + cz; }

  biomeAt(wx, wz) {
    const t = Noise.fbm2(wx * 0.0035 + 100, wz * 0.0035 - 70, 3, 2.1, 0.5);  // temperature -1..1
    const h = Noise.fbm2(wx * 0.004 + 40, wz * 0.004 + 90, 3, 2.1, 0.5);     // humidity   -1..1
    if (t < -0.18) return BIOME.SNOW;
    if (t > 0.35 && h < 0.05) return BIOME.DESERT;
    if (h > 0.22 && t > 0.12) return BIOME.FOREST;
    return BIOME.PLAINS;
  }

  heightAt(wx, wz) {
    const h = Noise.fbm2(wx * 0.018, wz * 0.018, 4, 2.1, 0.5); // -1..1
    const m = Noise.fbm2(wx * 0.006 + 100, wz * 0.006 - 70, 3, 2.2, 0.5);
    const hh = (h + 1) / 2;             // 0..1 rolling hills
    const mm = Math.pow(Math.max(0, (m + 1) / 2 - 0.5) * 2, 1.6); // ridge factor
    const flat = Math.max(0, 1 - Math.abs(hh - 0.5) * 4);         // flatter, lower ground near mid height
    const mmt = Noise.fbm2(wx * 0.004 - 30, wz * 0.004 + 20, 2, 2.2, 0.5);
    const mountains = Math.pow(Math.max(0, (mmt + 1) / 2 - 0.45) * 2, 1.4) * mm;
    let height = 15 + hh * 9 + mountains * 34 - flat * 2;
    return Math.floor(height);
  }

  getBlock(wx, wy, wz) {
    if (wy < 0) return Block.BEDROCK;
    if (wy >= WORLD_H) return Block.AIR;
    const cx = Math.floor(wx / CHUNK_SIZE), cz = Math.floor(wz / CHUNK_SIZE);
    const ch = this.chunks.get(this.key(cx, cz));
    if (!ch) return Block.AIR;
    return ch.data[((wx - cx * CHUNK_SIZE) + (wz - cz * CHUNK_SIZE) * CHUNK_SIZE) * WORLD_H + wy];
  }

  isOpaque(wx, wy, wz) {
    const id = this.getBlock(wx, wy, wz);
    return id !== Block.AIR && id !== Block.WATER && id !== Block.LAVA && id !== Block.ICE;
  }

  isSolid(wx, wy, wz) {
    const id = this.getBlock(wx, wy, wz);
    return id !== Block.AIR && id !== Block.WATER && id !== Block.LAVA;
  }

  setBlock(wx, wy, wz, id) {
    if (wy < 0 || wy >= WORLD_H) return;
    const cx = Math.floor(wx / CHUNK_SIZE), cz = Math.floor(wz / CHUNK_SIZE);
    const ch = this.chunks.get(this.key(cx, cz));
    if (!ch) return;
    const lx = wx - cx * CHUNK_SIZE, lz = wz - cz * CHUNK_SIZE;
    ch.data[(lx + lz * CHUNK_SIZE) * WORLD_H + wy] = id;
    ch.dirty = true;
    // boundary -> also rebuild neighbours
    if (lx === 0) this.markDirty(cx - 1, cz);
    if (lx === CHUNK_SIZE - 1) this.markDirty(cx + 1, cz);
    if (lz === 0) this.markDirty(cx, cz - 1);
    if (lz === CHUNK_SIZE - 1) this.markDirty(cx, cz + 1);
  }

  markDirty(cx, cz) {
    const ch = this.chunks.get(this.key(cx, cz));
    if (ch) ch.dirty = true;
  }

  ensureChunk(cx, cz) {
    const k = this.key(cx, cz);
    if (this.chunks.has(k)) return this.chunks.get(k);
    const chunk = { cx, cz, data: new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * WORLD_H), dirty: true, group: null, mesh: null, water: null, lava: null, ice: null };
    this.chunks.set(k, chunk);
    this.generateInto(chunk);
    return chunk;
  }

  generateInto(chunk) {
    const { cx, cz } = chunk;
    const data = chunk.data;

    const heights = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
    const biomes = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE);
    const baseX = cx * CHUNK_SIZE, baseZ = cz * CHUNK_SIZE;
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        heights[x + z * CHUNK_SIZE] = this.heightAt(baseX + x, baseZ + z);
        biomes[x + z * CHUNK_SIZE] = this.biomeAt(baseX + x, baseZ + z);
      }
    }

    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const wx = baseX + x, wz = baseZ + z;
        const h = heights[x + z * CHUNK_SIZE];
        const biome = biomes[x + z * CHUNK_SIZE];
        const nearWater = h <= SEA_LEVEL + 1;
        const snowy = biome === BIOME.SNOW || h > SNOW_LEVEL;
        const beach = nearWater && biome !== BIOME.DESERT && biome !== BIOME.SNOW;
        for (let y = 0; y < WORLD_H; y++) {
          let id = Block.AIR;
          if (y === 0) {
            id = Block.BEDROCK;
          } else if (y < h - 3) {
            id = Block.STONE;
            // cave carving (2 overlapping systems for wider, twistier caves)
            if (y > 2 && y < SEA_LEVEL &&
                (Noise.noise3(wx * 0.10, y * 0.12, wz * 0.10) > 0.60 ||
                 Noise.fbm3(wx * 0.04, y * 0.07, wz * 0.04, 2, 2.0, 0.5) > 0.52)) {
              id = Block.AIR;
            }
          } else if (y < h - 1) {
            if (beach) id = (y > h - 4) ? Block.SAND : Block.DIRT;
            else if (biome === BIOME.DESERT) id = (y > h - 3) ? Block.SAND : (y > h - 5 ? Block.SANDSTONE : Block.STONE);
            else if (snowy) id = Block.STONE;
            else id = Block.DIRT;
          } else if (y < h) {
            if (biome === BIOME.DESERT) id = Block.SAND;
            else if (snowy) id = Block.STONE;
            else id = Block.DIRT;
          } else if (y === h) {
            if (snowy) id = Block.SNOW;
            else if (biome === BIOME.DESERT) id = Block.SAND;
            else if (beach) id = Block.SAND;
            else id = Block.GRASS;
          } else if (y <= SEA_LEVEL) {
            id = (snowy && y === SEA_LEVEL) ? Block.ICE : Block.WATER;
          }
          data[(x + z * CHUNK_SIZE) * WORLD_H + y] = id;
        }
      }
    }

    // ores, gravel + lava pools in caves, obsidian around lava
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const wx = baseX + x, wz = baseZ + z;
        for (let y = 2; y < WORLD_H; y++) {
          const idx = (x + z * CHUNK_SIZE) * WORLD_H + y;
          const id = data[idx];
          if (id === Block.STONE) {
            // ore veins (single-frequency noise = blobby clusters)
            if (y < 50 && Noise.noise3(wx * 0.08 + 10, y * 0.09 + 30, wz * 0.08) > 0.60) {
              data[idx] = Block.COAL_ORE;
            } else if (y < 40 && Noise.noise3(wx * 0.07 + 100, y * 0.09 + 60, wz * 0.07) > 0.64) {
              data[idx] = Block.IRON_ORE;
            } else if (y < 26 && Noise.noise3(wx * 0.09 + 200, y * 0.10 + 90, wz * 0.09 + 50) > 0.70) {
              data[idx] = Block.GOLD_ORE;
            } else if (y < 16 && Noise.noise3(wx * 0.11 + 300, y * 0.11 + 120, wz * 0.11 + 80) > 0.74) {
              data[idx] = Block.DIAMOND_ORE;
            } else if (y < SEA_LEVEL - 2 && Noise.noise3(wx * 0.05 + 50, y * 0.05, wz * 0.05 + 30) > 0.58) {
              data[idx] = Block.GRAVEL;
            }
          } else if (id === Block.AIR && y > 2 && y < SEA_LEVEL - 2) {
            // lava pools on cave floors
            const below = data[(x + z * CHUNK_SIZE) * WORLD_H + (y - 1)];
            if (below !== Block.AIR && Noise.noise2(wx * 0.03 + 500, wz * 0.03 - 200) > 0.74) {
              data[idx] = Block.LAVA;
            }
          }
        }
      }
    }

    // obsidian ring around lava + rare surface lava ponds in mountains
    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        const wx = baseX + x, wz = baseZ + z;
        for (let y = 2; y < WORLD_H; y++) {
          const idx = (x + z * CHUNK_SIZE) * WORLD_H + y;
          if (data[idx] !== Block.LAVA) continue;
          for (let f = 0; f < 6; f++) {
            const d = FACES[f].dir;
            const bx = wx + d[0], by = y + d[1], bz = wz + d[2];
            if (by < 1 || by >= WORLD_H) continue;
            if (this.getBlock(bx, by, bz) === Block.STONE && Noise.noise3(bx * 0.2 + 7, by * 0.2 + 3, bz * 0.2) > 0.55) {
              this.writeBlock(bx, by, bz, Block.OBSIDIAN);
            }
          }
        }
      }
    }

    // trees / cacti
    for (let x = 2; x < CHUNK_SIZE - 2; x++) {
      for (let z = 2; z < CHUNK_SIZE - 2; z++) {
        const wx = baseX + x, wz = baseZ + z;
        const h = heights[x + z * CHUNK_SIZE];
        const biome = biomes[x + z * CHUNK_SIZE];
        const surface = data[(x + z * CHUNK_SIZE) * WORLD_H + h];
        if (h <= SEA_LEVEL) continue;
        if (biome === BIOME.DESERT) {
          if (surface === Block.SAND && Math.random() < 0.03) {
            const cact = 1 + Math.floor(Math.random() * 3);
            for (let i = 0; i < cact; i++) this.writeBlock(wx, h + 1 + i, wz, Block.CACTUS);
          }
          continue;
        }
        if (surface !== Block.GRASS) continue;
        const cold = biome === BIOME.SNOW || h > SNOW_LEVEL;
        const density = biome === BIOME.FOREST ? 0.14 : (cold ? 0.01 : 0.045);
        if (Math.random() > density) continue;
        this.placeTree(wx, h + 1, wz);
      }
    }
    chunk.generated = true;
  }

  placeTree(wx, wy, wz) {
    const trunkH = 4 + Math.floor(Math.random() * 3);
    for (let i = 0; i < trunkH; i++) this.writeBlock(wx, wy + i, wz, Block.LOG);
    const canopyBase = wy + trunkH - 2;
    for (let ly = 0; ly < 4; ly++) {
      const r = ly < 2 ? 2 : 1;
      for (let dx = -r; dx <= r; dx++) {
        for (let dz = -r; dz <= r; dz++) {
          if (Math.abs(dx) === r && Math.abs(dz) === r && ly < 3) continue;
          const bx = wx + dx, by = canopyBase + ly, bz = wz + dz;
          const existing = this.getBlock(bx, by, bz);
          if (existing === Block.AIR || existing === Block.LEAVES) {
            this.writeBlock(bx, by, bz, Block.LEAVES);
          }
        }
      }
    }
  }

  writeBlock(wx, wy, wz, id) {
    if (wy < 0 || wy >= WORLD_H) return;
    const cx = Math.floor(wx / CHUNK_SIZE), cz = Math.floor(wz / CHUNK_SIZE);
    const ch = this.chunks.get(this.key(cx, cz));
    if (!ch) return;
    const lx = wx - cx * CHUNK_SIZE, lz = wz - cz * CHUNK_SIZE;
    ch.data[(lx + lz * CHUNK_SIZE) * WORLD_H + wy] = id;
  }

  loadAround(px, pz, radius) {
    const R = radius !== undefined ? radius : this.renderDist;
    const pcx = Math.floor(px / CHUNK_SIZE), pcz = Math.floor(pz / CHUNK_SIZE);
    let changed = false;
    for (let dx = -R; dx <= R; dx++) {
      for (let dz = -R; dz <= R; dz++) {
        const cx = pcx + dx, cz = pcz + dz;
        if (!this.chunks.has(this.key(cx, cz))) {
          this.ensureChunk(cx, cz);
          changed = true;
        }
      }
    }
    // unload far chunks
    for (const [k, ch] of this.chunks) {
      if (Math.abs(ch.cx - pcx) > R + 2 || Math.abs(ch.cz - pcz) > R + 2) {
        this.disposeChunk(ch);
        this.chunks.delete(k);
      }
    }
    if (changed) this.remeshAll();
  }

  remeshAll() {
    for (const [k, ch] of this.chunks) {
      if (ch.dirty || !ch.mesh) this.buildMesh(ch);
    }
  }

  rebuildDirty() {
    for (const [k, ch] of this.chunks) {
      if (ch.dirty) this.buildMesh(ch);
    }
  }

  disposeChunk(ch) {
    if (ch.mesh) {
      ch.mesh.geometry.dispose();
      this.group.remove(ch.mesh);
    }
    if (ch.water) {
      ch.water.geometry.dispose();
      this.group.remove(ch.water);
    }
    if (ch.lava) {
      ch.lava.geometry.dispose();
      this.group.remove(ch.lava);
    }
    if (ch.ice) {
      ch.ice.geometry.dispose();
      this.group.remove(ch.ice);
    }
    ch.mesh = null; ch.water = null; ch.lava = null; ch.ice = null; ch.dirty = false;
  }

  buildMesh(chunk) {
    const cx = chunk.cx, cz = chunk.cz;
    const data = chunk.data;

    const pos = [], nor = [], uv = [], col = [], idx = [];
    const wPos = [], wNor = [], wUv = [], wCol = [], wIdx = [];
    const lPos = [], lNor = [], lUv = [], lCol = [], lIdx = [];
    const iPos = [], iNor = [], iUv = [], iCol = [], iIdx = [];

    for (let x = 0; x < CHUNK_SIZE; x++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        for (let y = 0; y < WORLD_H; y++) {
          const id = data[(x + z * CHUNK_SIZE) * WORLD_H + y];
          if (id === Block.AIR) continue;
          const wx = cx * CHUNK_SIZE + x, wz = cz * CHUNK_SIZE + z;
          if (id === Block.WATER) {
            this.emitFaces(chunk, wPos, wNor, wUv, wCol, wIdx, x, y, z, wx, y, wz, id, "water");
          } else if (id === Block.LAVA) {
            this.emitFaces(chunk, lPos, lNor, lUv, lCol, lIdx, x, y, z, wx, y, wz, id, "lava");
          } else if (id === Block.ICE) {
            this.emitFaces(chunk, iPos, iNor, iUv, iCol, iIdx, x, y, z, wx, y, wz, id, "ice");
          } else {
            this.emitFaces(chunk, pos, nor, uv, col, idx, x, y, z, wx, y, wz, id, null);
          }
        }
      }
    }

    if (chunk.mesh) { chunk.mesh.geometry.dispose(); this.group.remove(chunk.mesh); }
    if (chunk.water) { chunk.water.geometry.dispose(); this.group.remove(chunk.water); }
    if (chunk.lava) { chunk.lava.geometry.dispose(); this.group.remove(chunk.lava); }
    if (chunk.ice) { chunk.ice.geometry.dispose(); this.group.remove(chunk.ice); }

    chunk.mesh = this.makeMesh(pos, nor, uv, col, idx, this.terrainMat);
    chunk.water = this.makeMesh(wPos, wNor, wUv, wCol, wIdx, this.waterMat);
    chunk.lava = this.makeMesh(lPos, lNor, lUv, lCol, lIdx, this.lavaMat);
    chunk.ice = this.makeMesh(iPos, iNor, iUv, iCol, iIdx, this.iceMat);
    chunk.dirty = false;

    if (chunk.mesh) {
      chunk.mesh.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
      this.group.add(chunk.mesh);
    }
    if (chunk.water) {
      chunk.water.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
      this.group.add(chunk.water);
    }
    if (chunk.lava) {
      chunk.lava.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
      this.group.add(chunk.lava);
    }
    if (chunk.ice) {
      chunk.ice.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
      this.group.add(chunk.ice);
    }
  }

  makeMesh(pos, nor, uv, col, idx, material) {
    if (idx.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geom.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    geom.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geom.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geom.setIndex(idx);
    return new THREE.Mesh(geom, material);
  }

  emitFaces(chunk, pos, nor, uv, col, idx, x, y, z, wx, wy, wz, id, liquid) {
    const isLiquid = liquid !== null;
    const baseLight = isLiquid ? (liquid === "water" ? 0.72 : liquid === "lava" ? 0.95 : 0.9) : 0;
    for (let f = 0; f < 6; f++) {
      const face = FACES[f];
      const nx = wx + face.dir[0], ny = wy + face.dir[1], nz = wz + face.dir[2];
      const nb = this.getBlock(nx, ny, nz);
      const transparent = isLiquid ? (nb === Block.AIR) : (nb === Block.AIR || nb === Block.WATER || nb === Block.LAVA || nb === Block.ICE);
      if (!transparent) continue;

      const tile = TEXTURES.uvForTile(tileForFace(id, f));
      const base = FACE_BASE[f];
      const isLiquidTop = isLiquid && f === 2;
      const yOffset = isLiquidTop ? (liquid === "ice" ? 0 : -0.1) : 0;

      for (let i = 0; i < 4; i++) {
        const c = face.corners[i];
        const px = x + c[0];
        const py = y + c[1] + yOffset;
        const pz = z + c[2];
        pos.push(px, py, pz);
        nor.push(face.dir[0], face.dir[1], face.dir[2]);

        let u, v;
        switch (f) {
          case 0: u = c[2]; v = c[1]; break;
          case 1: u = 1 - c[2]; v = c[1]; break;
          case 2: u = c[0]; v = 1 - c[2]; break;
          case 3: u = c[0]; v = c[2]; break;
          case 4: u = 1 - c[0]; v = c[1]; break;
          case 5: u = c[0]; v = c[1]; break;
        }
        uv.push(tile.u0 + u * tile.du, tile.v0 + v * tile.dv);

        const ao = this.vertexAO(wx, wy, wz, face, c);
        const shade = isLiquid ? baseLight : 0.5 + 0.5 * ao;
        const light = base * shade;
        col.push(light, light, light);
      }

      const n = pos.length / 3;
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
  }

  vertexAO(wx, wy, wz, face, corner) {
    const a = face.a, b = face.b;
    const aComp = a[0] ? 0 : (a[1] ? 1 : 2);
    const bComp = b[0] ? 0 : (b[1] ? 1 : 2);
    const sa = corner[aComp] === 1 ? 1 : -1;
    const sb = corner[bComp] === 1 ? 1 : -1;

    const offA = a.map(v => v * sa);
    const offB = b.map(v => v * sb);

    const s1 = this.isOpaque(wx + face.dir[0] + offA[0], wy + face.dir[1] + offA[1], wz + face.dir[2] + offA[2]);
    const s2 = this.isOpaque(wx + face.dir[0] + offB[0], wy + face.dir[1] + offB[1], wz + face.dir[2] + offB[2]);
    const s3 = this.isOpaque(wx + face.dir[0] + offA[0] + offB[0], wy + face.dir[1] + offA[1] + offB[1], wz + face.dir[2] + offA[2] + offB[2]);

    const ao = (s1 && s2) ? 0 : 3 - (s1 + s2 + s3);
    return ao / 3;
  }

  findSpawn() {
    for (let r = 0; r < 30; r++) {
      for (let a = 0; a < 8; a++) {
        const x = Math.round(Math.cos(a * Math.PI / 4) * r * 4);
        const z = Math.round(Math.sin(a * Math.PI / 4) * r * 4);
        const top = this.heightAt(x, z);
        if (top <= SEA_LEVEL || top >= SNOW_LEVEL) continue;
        if (this.getBlock(x, top, z) !== Block.GRASS) continue;
        const b = this.biomeAt(x, z);
        if (b === BIOME.DESERT || b === BIOME.SNOW) continue;
        return { x, z, y: top + 1 };
      }
    }
    return { x: 0, z: 0, y: this.heightAt(0, 0) + 1 };
  }
}
