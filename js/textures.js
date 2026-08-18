// Procedurally painted pixel textures + a texture atlas.
// No external assets: every tile is drawn on a canvas at boot.

const Block = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  COBBLE: 4,
  SAND: 5,
  LOG: 6,
  PLANKS: 7,
  LEAVES: 8,
  SNOW: 9,
  GLASS: 10,
  BRICK: 11,
  BEDROCK: 12,
  WATER: 13,
  LAVA: 14,
  OBSIDIAN: 15,
  COAL_ORE: 16,
  IRON_ORE: 17,
  GOLD_ORE: 18,
  DIAMOND_ORE: 19,
  GRAVEL: 20,
  ICE: 21,
  CACTUS: 22,
  SANDSTONE: 23,
};

const TILE_SIZE = 16;
const ATLAS_COLS = 8;
const ATLAS_ROWS = 4;

// tile index -> name, row-major in the atlas canvas
const TILE_NAMES = [
  "grass_top", "grass_side", "dirt", "stone", "cobble", "sand", "log_side", "log_top",
  "planks", "leaves", "snow", "glass", "brick", "water", "bedrock", "stone_brick",
  "lava", "obsidian", "coal_ore", "iron_ore", "gold_ore", "diamond_ore", "gravel", "ice",
  "cactus", "sandstone",
];

const Tile = (() => {
  const index = {};
  TILE_NAMES.forEach((n, i) => (index[n] = i));
  return index;
})();

const BLOCKS = {
  [Block.GRASS]: { name: "Grass", tile: [Tile.grass_top, Tile.grass_side, Tile.dirt] },
  [Block.DIRT]: { name: "Dirt", tile: [Tile.dirt, Tile.dirt, Tile.dirt] },
  [Block.STONE]: { name: "Stone", tile: [Tile.stone, Tile.stone, Tile.stone] },
  [Block.COBBLE]: { name: "Cobblestone", tile: [Tile.cobble, Tile.cobble, Tile.cobble] },
  [Block.SAND]: { name: "Sand", tile: [Tile.sand, Tile.sand, Tile.sand] },
  [Block.LOG]: { name: "Oak Log", tile: [Tile.log_top, Tile.log_side, Tile.log_top] },
  [Block.PLANKS]: { name: "Oak Planks", tile: [Tile.planks, Tile.planks, Tile.planks] },
  [Block.LEAVES]: { name: "Leaves", tile: [Tile.leaves, Tile.leaves, Tile.leaves] },
  [Block.SNOW]: { name: "Snow", tile: [Tile.snow, Tile.snow, Tile.snow] },
  [Block.GLASS]: { name: "Glass", tile: [Tile.glass, Tile.glass, Tile.glass] },
  [Block.BRICK]: { name: "Bricks", tile: [Tile.brick, Tile.brick, Tile.brick] },
  [Block.BEDROCK]: { name: "Bedrock", tile: [Tile.bedrock, Tile.bedrock, Tile.bedrock] },
  [Block.LAVA]: { name: "Lava", tile: [Tile.lava, Tile.lava, Tile.lava] },
  [Block.OBSIDIAN]: { name: "Obsidian", tile: [Tile.obsidian, Tile.obsidian, Tile.obsidian] },
  [Block.COAL_ORE]: { name: "Coal Ore", tile: [Tile.coal_ore, Tile.coal_ore, Tile.coal_ore] },
  [Block.IRON_ORE]: { name: "Iron Ore", tile: [Tile.iron_ore, Tile.iron_ore, Tile.iron_ore] },
  [Block.GOLD_ORE]: { name: "Gold Ore", tile: [Tile.gold_ore, Tile.gold_ore, Tile.gold_ore] },
  [Block.DIAMOND_ORE]: { name: "Diamond Ore", tile: [Tile.diamond_ore, Tile.diamond_ore, Tile.diamond_ore] },
  [Block.GRAVEL]: { name: "Gravel", tile: [Tile.gravel, Tile.gravel, Tile.gravel] },
  [Block.ICE]: { name: "Ice", tile: [Tile.ice, Tile.ice, Tile.ice] },
  [Block.CACTUS]: { name: "Cactus", tile: [Tile.cactus, Tile.cactus, Tile.cactus] },
  [Block.SANDSTONE]: { name: "Sandstone", tile: [Tile.sandstone, Tile.sandstone, Tile.sandstone] },
};

const TEXTURES = (() => {
  const canvas = document.createElement("canvas");
  canvas.width = ATLAS_COLS * TILE_SIZE;
  canvas.height = ATLAS_ROWS * TILE_SIZE;
  const ctx = canvas.getContext("2d");

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const rand = mulberry32(1337);

  function fillTile(tx, ty, color) {
    ctx.fillStyle = color;
    ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
  }
  function px(tx, ty, x, y, color) {
    ctx.fillStyle = color;
    ctx.fillRect(tx * TILE_SIZE + x, ty * TILE_SIZE + y, 1, 1);
  }

  function drawGrassTop(tx, ty) {
    fillTile(tx, ty, "#5cbf3a");
    for (let i = 0; i < 60; i++) {
      const x = Math.floor(rand() * 16), y = Math.floor(rand() * 16);
      const shades = ["#4ea832", "#6cd14a", "#7fdc5c", "#55b53a"];
      px(tx, ty, x, y, shades[Math.floor(rand() * shades.length)]);
    }
    for (let i = 0; i < 12; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16), "#3f942b");
    }
  }

  function drawGrassSide(tx, ty) {
    fillTile(tx, ty, "#8a5a33");
    for (let i = 0; i < 40; i++) {
      px(tx, ty, Math.floor(rand() * 16), 5 + Math.floor(rand() * 11),
        ["#7c4e2c", "#96633c", "#6e4426"][Math.floor(rand() * 3)]);
    }
    for (let x = 0; x < 16; x++) {
      const c = ["#5cbf3a", "#4ea832", "#6cd14a"][Math.floor(rand() * 3)];
      ctx.fillStyle = c;
      ctx.fillRect(tx * TILE_SIZE + x, ty * TILE_SIZE + (1 + (rand() < 0.5 ? 0 : 1)), 1, 3 - (rand() < 0.3 ? 1 : 0));
    }
  }

  function drawDirt(tx, ty) {
    fillTile(tx, ty, "#8a5a33");
    for (let i = 0; i < 55; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#7c4e2c", "#96633c", "#6e4426", "#a06a40"][Math.floor(rand() * 4)]);
    }
  }

  function drawStone(tx, ty) {
    fillTile(tx, ty, "#8a8a8a");
    for (let i = 0; i < 45; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#7c7c7c", "#979797", "#a3a3a3", "#6e6e6e"][Math.floor(rand() * 4)]);
    }
  }

  function drawCobble(tx, ty) {
    fillTile(tx, ty, "#6f6f6f");
    const stones = [];
    for (let i = 0; i < 9; i++) {
      stones.push([Math.floor(rand() * 9) + (i % 3) * 2, Math.floor(rand() * 9) + Math.floor(i / 3) * 2,
        ["#808080", "#777777", "#8a8a8a"][Math.floor(rand() * 3)]]);
    }
    for (const [x, y, c] of stones) {
      ctx.fillStyle = c;
      ctx.fillRect(tx * TILE_SIZE + x, ty * TILE_SIZE + y, 5, 5);
    }
  }

  function drawSand(tx, ty) {
    fillTile(tx, ty, "#dbc77d");
    for (let i = 0; i < 50; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#c9b469", "#e6d493", "#bda75c"][Math.floor(rand() * 3)]);
    }
  }

  function drawLogSide(tx, ty) {
    fillTile(tx, ty, "#6b4a2b");
    for (let i = 0; i < 5; i++) {
      const y = i * 3 + Math.floor(rand() * 2);
      ctx.fillStyle = "#5a3d23";
      ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE + y, 16, 1);
      ctx.fillStyle = "#7d5733";
      ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE + y + 1, 16, 1);
    }
    for (let x = 0; x < 16; x += 3) {
      px(tx, ty, x + Math.floor(rand() * 2), Math.floor(rand() * 16), "#4a3018");
    }
  }

  function drawLogTop(tx, ty) {
    fillTile(tx, ty, "#7d5733");
    ctx.fillStyle = "#5a3d23";
    ctx.fillRect(tx * TILE_SIZE + 2, ty * TILE_SIZE + 2, 12, 12);
    ctx.fillStyle = "#8d653d";
    ctx.fillRect(tx * TILE_SIZE + 5, ty * TILE_SIZE + 5, 6, 6);
    ctx.fillStyle = "#b98a52";
    ctx.fillRect(tx * TILE_SIZE + 6, ty * TILE_SIZE + 6, 4, 4);
    ctx.fillStyle = "#c9a06b";
    ctx.fillRect(tx * TILE_SIZE + 7, ty * TILE_SIZE + 7, 2, 2);
  }

  function drawPlanks(tx, ty) {
    fillTile(tx, ty, "#a97d46");
    for (let y = 0; y < 4; y++) {
      ctx.fillStyle = ["#8d653d", "#b98a52"][y % 2];
      ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE + y * 4, 16, 4);
      ctx.fillStyle = "#5a3d23";
      ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE + y * 4, 16, 1);
    }
    ctx.fillStyle = "#5a3d23";
    ctx.fillRect(tx * TILE_SIZE + 7, ty * TILE_SIZE, 1, 16);
  }

  function drawLeaves(tx, ty) {
    fillTile(tx, ty, "#2e7d32");
    for (let i = 0; i < 90; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#388e3c", "#2e7d32", "#43a047", "#1b5e20", "#4caf50"][Math.floor(rand() * 5)]);
    }
    ctx.fillStyle = "#1b5e20";
    ctx.fillRect(tx * TILE_SIZE + 2, ty * TILE_SIZE + 6, 3, 3);
    ctx.fillRect(tx * TILE_SIZE + 10, ty * TILE_SIZE + 2, 3, 3);
  }

  function drawSnow(tx, ty) {
    fillTile(tx, ty, "#f5f5f5");
    for (let i = 0; i < 40; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16), "#ffffff");
    }
    ctx.fillStyle = "#e0e6f0";
    ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, 16, 2);
  }

  function drawGlass(tx, ty) {
    fillTile(tx, ty, "#d6f6ff");
    ctx.strokeStyle = "#7fb8c9";
    ctx.lineWidth = 2;
    ctx.strokeRect(tx * TILE_SIZE + 1, ty * TILE_SIZE + 1, 14, 14);
    ctx.fillStyle = "rgba(255,255,255,.75)";
    ctx.fillRect(tx * TILE_SIZE + 3, ty * TILE_SIZE + 3, 5, 5);
    ctx.fillRect(tx * TILE_SIZE + 9, ty * TILE_SIZE + 9, 4, 4);
  }

  function drawBrick(tx, ty) {
    fillTile(tx, ty, "#b03a2e");
    ctx.fillStyle = "#7d1f1a";
    for (let row = 0; row < 4; row++) {
      ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE + row * 4, 16, 1);
      const offset = row % 2 === 0 ? 0 : -4;
      for (let x = -1; x < 4; x++) {
        ctx.fillRect(tx * TILE_SIZE + x * 4 + offset, ty * TILE_SIZE + row * 4, 1, 4);
      }
    }
  }

  function drawWater(tx, ty) {
    fillTile(tx, ty, "#2f6fc2");
    for (let i = 0; i < 25; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#3a7fd6", "#2860b0", "#4a8fdd"][Math.floor(rand() * 3)]);
    }
  }

  function drawBedrock(tx, ty) {
    fillTile(tx, ty, "#2e2e2e");
    for (let i = 0; i < 80; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#3c3c3c", "#222222", "#4a4a4a", "#171717"][Math.floor(rand() * 4)]);
    }
  }

  function drawStoneBrick(tx, ty) {
    fillTile(tx, ty, "#8a8a8a");
    for (let row = 0; row < 4; row++) {
      ctx.fillStyle = "#6e6e6e";
      ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE + row * 4, 16, 1);
      const offset = row % 2 === 0 ? 0 : -4;
      for (let x = -1; x < 4; x++) {
        ctx.fillRect(tx * TILE_SIZE + x * 4 + offset, ty * TILE_SIZE + row * 4, 1, 4);
      }
    }
  }

  function drawLava(tx, ty) {
    fillTile(tx, ty, "#c2410b");
    for (let i = 0; i < 50; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#ea580c", "#f97316", "#d9480f", "#b91c1c"][Math.floor(rand() * 4)]);
    }
    for (let i = 0; i < 18; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#fdba74", "#fed7aa"][Math.floor(rand() * 2)]);
    }
  }

  function drawObsidian(tx, ty) {
    fillTile(tx, ty, "#160b24");
    for (let i = 0; i < 50; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#241338", "#2d1b42", "#0e0618", "#3a1f52"][Math.floor(rand() * 4)]);
    }
    for (let i = 0; i < 12; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16), "#7c5ba8");
    }
  }

  function drawOre(tx, ty, blob, base) {
    fillTile(tx, ty, base || "#8a8a8a");
    for (let i = 0; i < 40; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#7c7c7c", "#979797", "#6e6e6e"][Math.floor(rand() * 3)]);
    }
    for (let i = 0; i < 7; i++) {
      const x = Math.floor(rand() * 13), y = Math.floor(rand() * 13);
      const s = 1 + Math.floor(rand() * 3);
      ctx.fillStyle = blob;
      ctx.fillRect(tx * TILE_SIZE + x, ty * TILE_SIZE + y, s, s);
    }
  }

  function drawCoalOre(tx, ty) { drawOre(tx, ty, "#222222"); }
  function drawIronOre(tx, ty) { drawOre(tx, ty, "#d9a066"); }
  function drawGoldOre(tx, ty) { drawOre(tx, ty, "#f6cf4a"); }
  function drawDiamondOre(tx, ty) { drawOre(tx, ty, "#5eead4"); }

  function drawGravel(tx, ty) {
    fillTile(tx, ty, "#7a7266");
    for (let i = 0; i < 80; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#8a8174", "#696157", "#91887b", "#5d554b"][Math.floor(rand() * 4)]);
    }
  }

  function drawIce(tx, ty) {
    fillTile(tx, ty, "#aee4f5");
    for (let i = 0; i < 40; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#bfecf8", "#9adcf2", "#cff2fa"][Math.floor(rand() * 3)]);
    }
    ctx.fillStyle = "rgba(255,255,255,.8)";
    ctx.fillRect(tx * TILE_SIZE + 3, ty * TILE_SIZE + 5, 2, 5);
    ctx.fillRect(tx * TILE_SIZE + 10, ty * TILE_SIZE + 8, 2, 4);
  }

  function drawCactus(tx, ty) {
    fillTile(tx, ty, "#2f9e44");
    for (let i = 0; i < 60; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16),
        ["#37b24d", "#2b8a3e", "#51cf66"][Math.floor(rand() * 3)]);
    }
    // ridges
    ctx.fillStyle = "#1f7a33";
    ctx.fillRect(tx * TILE_SIZE + 4, ty * TILE_SIZE, 1, 16);
    ctx.fillRect(tx * TILE_SIZE + 11, ty * TILE_SIZE, 1, 16);
    ctx.fillStyle = "#5fdc7a";
    ctx.fillRect(tx * TILE_SIZE + 0, ty * TILE_SIZE, 2, 16);
    ctx.fillRect(tx * TILE_SIZE + 13, ty * TILE_SIZE, 3, 16);
  }

  function drawSandstone(tx, ty) {
    fillTile(tx, ty, "#e0d29a");
    ctx.fillStyle = "#c9b469";
    ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, 16, 2);
    ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE + 7, 16, 2);
    ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE + 14, 16, 2);
    for (let i = 0; i < 20; i++) {
      px(tx, ty, Math.floor(rand() * 16), Math.floor(rand() * 16), "#d4c27e");
    }
  }

  const painters = [
    drawGrassTop, drawGrassSide, drawDirt, drawStone,
    drawCobble, drawSand, drawLogSide, drawLogTop,
    drawPlanks, drawLeaves, drawSnow, drawGlass,
    drawBrick, drawWater, drawBedrock, drawStoneBrick,
    drawLava, drawObsidian, drawCoalOre, drawIronOre,
    drawGoldOre, drawDiamondOre, drawGravel, drawIce,
    drawCactus, drawSandstone,
  ];

  painters.forEach((p, i) => p(i % ATLAS_COLS, Math.floor(i / ATLAS_COLS)));

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.wrapS = THREE.ClampToEdgeWrapping;
  texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.encoding = THREE.sRGBEncoding;

  function uvForTile(tileIdx) {
    const col = tileIdx % ATLAS_COLS;
    const row = Math.floor(tileIdx / ATLAS_COLS);
    const u0 = (col * TILE_SIZE + 0.5) / (ATLAS_COLS * TILE_SIZE);
    // flipY=true in three.js: v=1 maps to the canvas top row.
    const vTop = 1 - (row * TILE_SIZE + 0.5) / (ATLAS_ROWS * TILE_SIZE);
    const du = (TILE_SIZE - 1) / (ATLAS_COLS * TILE_SIZE);
    const dv = (TILE_SIZE - 1) / (ATLAS_ROWS * TILE_SIZE);
    return { u0, v0: vTop - dv, du, dv };
  }

  return { atlas: canvas, texture, uvForTile };
})();