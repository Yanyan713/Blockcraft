// Blockcraft — main game bootstrap: scene, sky, UI, input, game loop.

(function () {
  "use strict";

  const Settings = {
    layout: "wasd",
    fov: 75,
    renderDist: 6,
    sensitivity: 1.0,
    mode: "creative",
    audio: true,
  };

  const $ = (id) => document.getElementById(id);

  let renderer, scene, camera;
  let world, player, ambience;
  let playing = false;
  let currentHit = null;
  let selectedIndex = 0;
  let highlight;
  let clouds = [];
  let currentRadius = 0;
  let chunkTimer = 0;
  let breakCooldown = 0;
  let lastFrame = performance.now();

  const hotbarBlocks = [
    Block.GRASS, Block.DIRT, Block.STONE, Block.COBBLE, Block.SAND,
    Block.PLANKS, Block.LOG, Block.LEAVES, Block.OBSIDIAN,
  ];
  const allBlocks = [
    Block.GRASS, Block.DIRT, Block.STONE, Block.COBBLE, Block.SAND,
    Block.LOG, Block.PLANKS, Block.LEAVES, Block.SNOW, Block.GLASS,
    Block.BRICK, Block.BEDROCK, Block.SANDSTONE, Block.GRAVEL, Block.ICE,
    Block.CACTUS, Block.COAL_ORE, Block.IRON_ORE, Block.GOLD_ORE,
    Block.DIAMOND_ORE, Block.LAVA, Block.OBSIDIAN,
  ];

  // ---------------- Renderer / scene ----------------
  function initScene() {
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    $("game-canvas").appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(Settings.fov, window.innerWidth / window.innerHeight, 0.1, 1200);
    camera.rotation.order = "YXZ";

    buildSky();
    buildClouds();

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    const hlEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.001, 1.001, 1.001));
    highlight = new THREE.LineSegments(hlEdges, new THREE.LineBasicMaterial({ color: 0x000000 }));
    highlight.visible = false;
    scene.add(highlight);

    renderer.domElement.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  function buildSky() {
    const geo = new THREE.SphereGeometry(400, 24, 16);
    const pos = geo.attributes.position;
    const cols = [];
    const zenith = new THREE.Color(0x4f9bff);
    const horizon = new THREE.Color(0xcfeaff);
    const below = new THREE.Color(0x2c4a66);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const h = Math.max(-1, Math.min(1, pos.getY(i) / 400));
      if (h >= 0) c.copy(horizon).lerp(zenith, Math.pow(h, 0.55));
      else c.copy(horizon).lerp(below, Math.min(1, -h * 2.2));
      cols.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
    const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
    scene.add(dome);

    const sunCanvas = document.createElement("canvas");
    sunCanvas.width = 64; sunCanvas.height = 64;
    const sg = sunCanvas.getContext("2d");
    const grad = sg.createRadialGradient(32, 32, 2, 32, 32, 30);
    grad.addColorStop(0, "rgba(255,255,230,1)");
    grad.addColorStop(0.4, "rgba(255,240,180,0.9)");
    grad.addColorStop(1, "rgba(255,220,120,0)");
    sg.fillStyle = grad;
    sg.fillRect(0, 0, 64, 64);
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(sunCanvas), fog: false, depthWrite: false }));
    sun.scale.set(70, 70, 1);
    sun.position.set(220, 170, -170);
    scene.add(sun);

    const moonCanvas = document.createElement("canvas");
    moonCanvas.width = 32; moonCanvas.height = 32;
    const mg = moonCanvas.getContext("2d");
    const mgrad = mg.createRadialGradient(16, 16, 1, 16, 16, 14);
    mgrad.addColorStop(0, "rgba(240,244,255,0.85)");
    mgrad.addColorStop(1, "rgba(240,244,255,0)");
    mg.fillStyle = mgrad;
    mg.fillRect(0, 0, 32, 32);
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(moonCanvas), fog: false, depthWrite: false }));
    moon.scale.set(38, 38, 1);
    moon.position.set(-220, 160, 170);
    scene.add(moon);
  }

  function buildClouds() {
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, fog: false });
    for (let i = 0; i < 26; i++) {
      const cloud = new THREE.Group();
      const parts = 3 + Math.floor(Math.random() * 4);
      for (let p = 0; p < parts; p++) {
        const w = 14 + Math.random() * 18;
        const h = 3 + Math.random() * 3;
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 7 + Math.random() * 8), cloudMat);
        mesh.position.set(p * 12 - parts * 5 + Math.random() * 6, Math.random() * 2, Math.random() * 8);
        cloud.add(mesh);
      }
      cloud.position.set(Math.random() * 400 - 200, 58 + Math.random() * 22, Math.random() * 400 - 200);
      clouds.push({ group: cloud, speed: 0.3 + Math.random() * 0.5, dir: Math.random() < 0.5 ? 1 : -1 });
      scene.add(cloud);
    }
  }

  function updateClouds(dt) {
    for (const cl of clouds) {
      cl.group.position.x += cl.speed * cl.dir * dt;
      if (cl.group.position.x > 240) cl.group.position.x = -240;
      if (cl.group.position.x < -240) cl.group.position.x = 240;
    }
  }

  function applyFog() {
    const far = Settings.renderDist * CHUNK_SIZE;
    scene.fog = new THREE.Fog(0xcfeaff, far * 0.55, far * 1.02);
  }

  // ---------------- World / game start ----------------
  function startGame() {
    if (world) {
      scene.remove(world.group);
      world = null;
    }
    const seed = Math.floor(Math.random() * 1e9);
    world = new World(seed, Settings.renderDist);
    scene.add(world.group);

    player = new Player(camera, world, Settings);
    if (ambience) ambience.stop();
    ambience = new Ambience();
    if (Settings.audio) ambience.start();

    window.__bc = { world, player, Block, BLOCKS, BIOME, SEA_LEVEL };

    applyFog();
    world.loadAround(0, 0, Math.min(Settings.renderDist, 3));
    currentRadius = Math.min(Settings.renderDist, 3);

    const spawn = world.findSpawn();
    player.spawn(spawn.x + 0.5, spawn.y, spawn.z + 0.5, Math.PI / 3);

    $("menu").classList.add("hidden");
    playing = true;
    lockPointer();
    updateModeLabel();
    buildHotbar();
    toast("Click blocks to break · right-click to place · double-space to fly");
  }

  // ---------------- Streaming ----------------
  function streamChunks(dt) {
    chunkTimer -= dt;
    if (chunkTimer <= 0) {
      chunkTimer = 0.35;
      if (currentRadius < Settings.renderDist) {
        currentRadius += 1;
        world.loadAround(player.pos.x, player.pos.z, currentRadius);
      } else {
        world.loadAround(player.pos.x, player.pos.z, Settings.renderDist);
      }
    }
  }

  // ---------------- Voxel raycast (DDA) ----------------
  function raycastVoxel(origin, dir, maxDist) {
    let x = Math.floor(origin.x), y = Math.floor(origin.y), z = Math.floor(origin.z);
    const stepX = dir.x > 0 ? 1 : (dir.x < 0 ? -1 : 0);
    const stepY = dir.y > 0 ? 1 : (dir.y < 0 ? -1 : 0);
    const stepZ = dir.z > 0 ? 1 : (dir.z < 0 ? -1 : 0);
    const tDeltaX = dir.x === 0 ? Infinity : Math.abs(1 / dir.x);
    const tDeltaY = dir.y === 0 ? Infinity : Math.abs(1 / dir.y);
    const tDeltaZ = dir.z === 0 ? Infinity : Math.abs(1 / dir.z);
    let tMaxX = dir.x === 0 ? Infinity : (stepX > 0 ? (x + 1 - origin.x) : (origin.x - x)) / Math.abs(dir.x);
    let tMaxY = dir.y === 0 ? Infinity : (stepY > 0 ? (y + 1 - origin.y) : (origin.y - y)) / Math.abs(dir.y);
    let tMaxZ = dir.z === 0 ? Infinity : (stepZ > 0 ? (z + 1 - origin.z) : (origin.z - z)) / Math.abs(dir.z);
    let t = 0;
    let prevX = x, prevY = y, prevZ = z;
    while (t <= maxDist) {
      if (y >= 0 && y < WORLD_H && world.getBlock(x, y, z) !== Block.AIR) {
        return { x, y, z, px: prevX, py: prevY, pz: prevZ, dist: t };
      }
      prevX = x; prevY = y; prevZ = z;
      if (tMaxX < tMaxY && tMaxX < tMaxZ) { x += stepX; t = tMaxX; tMaxX += tDeltaX; }
      else if (tMaxY < tMaxZ) { y += stepY; t = tMaxY; tMaxY += tDeltaY; }
      else { z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ; }
    }
    return null;
  }

  function updateHighlight() {
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const eye = camera.position.clone();
    const hit = raycastVoxel(eye, dir, 6.5);
    currentHit = hit;
    if (hit) {
      highlight.visible = true;
      highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    } else {
      highlight.visible = false;
    }
  }

  function breakBlock() {
    if (!currentHit) return;
    world.setBlock(currentHit.x, currentHit.y, currentHit.z, Block.AIR);
    world.rebuildDirty();
  }

  function placeBlock() {
    if (!currentHit) return;
    const { px, py, pz } = currentHit;
    if (world.getBlock(px, py, pz) !== Block.AIR) return;
    if (player.overlapsBlock(px, py, pz)) return;
    if (Math.hypot(px + 0.5 - player.pos.x, py + 0.5 - (player.pos.y + player.eye), pz + 0.5 - player.pos.z) > 7) return;
    world.setBlock(px, py, pz, selectedBlock());
    world.rebuildDirty();
  }

  function selectedBlock() {
    return hotbarBlocks[selectedIndex];
  }

  // ---------------- Pointer lock / pause ----------------
  function lockPointer() {
    renderer.domElement.requestPointerLock();
  }

  document.addEventListener("pointerlockchange", () => {
    const locked = document.pointerLockElement === renderer.domElement;
    if (!locked && playing) {
      $("pause-overlay").classList.remove("hidden");
    } else {
      $("pause-overlay").classList.add("hidden");
    }
  });

  $("pause-overlay").addEventListener("mousedown", () => {
    if (playing) lockPointer();
  });

  // ---------------- Input ----------------
  document.addEventListener("mousemove", (e) => {
    if (document.pointerLockElement !== renderer.domElement || !player) return;
    player.addLook(e.movementX, e.movementY);
  });

  document.addEventListener("mousedown", (e) => {
    if (!playing || document.pointerLockElement !== renderer.domElement) return;
    if (e.button === 0) {
      if (Settings.mode === "survival" && breakCooldown > 0) return;
      breakBlock();
      if (Settings.mode === "survival") breakCooldown = 0.25;
    } else if (e.button === 2) {
      placeBlock();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!playing) return;
    const num = parseInt(e.key, 10);
    if (num >= 1 && num <= 9) { selectedIndex = num - 1; refreshHotbar(); }
    if (e.code === "KeyE") toggleInventory();
    if (e.code === "KeyM") toggleMode();
  });

  document.addEventListener("wheel", (e) => {
    if (!playing) return;
    selectedIndex = (selectedIndex + (e.deltaY > 0 ? 1 : -1) + 9) % 9;
    refreshHotbar();
  }, { passive: true });

  // ---------------- Mode ----------------
  function toggleMode() {
    Settings.mode = Settings.mode === "creative" ? "survival" : "creative";
    updateModeLabel();
    toast(Settings.mode === "creative" ? "Creative mode" : "Survival mode");
  }

  function updateModeLabel() {
    $("mode-label").textContent = Settings.mode.toUpperCase();
  }

  // ---------------- Hotbar / inventory ----------------
  function blockIcon(id) {
    const size = 32;
    const c = document.createElement("canvas");
    c.width = size; c.height = size;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    const def = BLOCKS[id];
    const tileIdx = def.tile[1];
    const col = tileIdx % ATLAS_COLS, row = Math.floor(tileIdx / ATLAS_COLS);
    g.drawImage(TEXTURES.atlas, col * TILE_SIZE, row * TILE_SIZE, TILE_SIZE, TILE_SIZE, 0, 0, size, size);
    g.fillStyle = "rgba(0,0,0,0.18)";
    g.fillRect(0, size * 0.78, size, size * 0.22);
    g.fillStyle = "rgba(255,255,255,0.16)";
    g.fillRect(0, 0, size, 2);
    return c;
  }

  function buildHotbar() {
    const bar = $("hotbar");
    bar.innerHTML = "";
    hotbarBlocks.forEach((id, i) => {
      const slot = document.createElement("div");
      slot.className = "hotbar-slot" + (i === selectedIndex ? " selected" : "");
      const icon = blockIcon(id);
      icon.title = BLOCKS[id].name;
      slot.appendChild(icon);
      const num = document.createElement("span");
      num.className = "slot-num";
      num.textContent = i + 1;
      slot.appendChild(num);
      slot.addEventListener("mousedown", () => { selectedIndex = i; refreshHotbar(); });
      bar.appendChild(slot);
    });
  }

  function refreshHotbar() {
    const slots = $("hotbar").children;
    for (let i = 0; i < slots.length; i++) {
      slots[i].className = "hotbar-slot" + (i === selectedIndex ? " selected" : "");
    }
  }

  function toggleInventory() {
    const inv = $("inventory");
    inv.classList.toggle("hidden");
  }

  function buildInventory() {
    const grid = $("inv-grid");
    grid.innerHTML = "";
    allBlocks.forEach((id) => {
      const slot = document.createElement("div");
      slot.className = "inv-slot";
      const icon = blockIcon(id);
      icon.title = BLOCKS[id].name;
      slot.appendChild(icon);
      slot.addEventListener("click", () => {
        hotbarBlocks[selectedIndex] = id;
        buildHotbar();
        $("inventory").classList.add("hidden");
        toast(BLOCKS[id].name + " selected");
      });
      grid.appendChild(slot);
    });
  }

  // ---------------- Debug / toast ----------------
  function updateDebug() {
    const d = $("debug");
    if (!d || !player || !world) return;
    const chunk = Math.floor(player.pos.x / CHUNK_SIZE) + ", " + Math.floor(player.pos.z / CHUNK_SIZE);
    d.textContent =
      "x " + player.pos.x.toFixed(1) + "\n" +
      "y " + player.pos.y.toFixed(1) + "\n" +
      "z " + player.pos.z.toFixed(1) + "\n" +
      "chunk " + chunk + "\n" +
      "chunks " + world.chunks.size + "\n" +
      (player.flying ? "Flying" : player.grounded ? "Grounded" : "Air") + "\n" +
      "fps " + Math.round(1 / dtAvg);
  }

  let dtAvg = 1 / 60;

  let toastTimer = null;
  function toast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  // ---------------- Ambient audio ----------------
  class Ambience {
    constructor() {
      this.ctx = null;
      this.nodes = [];
    }
    start() {
      try {
        this.ctx = new (window.AudioContext || window.webkitAudioContext)();
        const ctx = this.ctx;
        const master = ctx.createGain();
        master.gain.value = 0.35;
        master.connect(ctx.destination);

        // wind: filtered brown noise
        const len = ctx.sampleRate * 4;
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          const white = Math.random() * 2 - 1;
          last = (last + 0.02 * white) / 1.02;
          data[i] = last * 3.2;
        }
        const noise = ctx.createBufferSource();
        noise.buffer = buf;
        noise.loop = true;
        const lp = ctx.createBiquadFilter();
        lp.type = "lowpass";
        lp.frequency.value = 260;
        const ng = ctx.createGain();
        ng.gain.value = 0.07;
        noise.connect(lp).connect(ng).connect(master);
        noise.start();
        this.nodes.push(noise);

        // soft warm pad
        const padGain = ctx.createGain();
        padGain.gain.value = 0.0;
        padGain.gain.linearRampToValueAtTime(0.045, ctx.currentTime + 6);
        const oscs = [];
        for (const f of [220, 277.18, 329.63, 440]) {
          const o = ctx.createOscillator();
          o.type = "sine";
          o.frequency.value = f;
          const oG = ctx.createGain();
          oG.gain.value = 0.25;
          o.connect(oG).connect(padGain);
          o.start();
          this.nodes.push(o);
        }
        padGain.connect(master);
        this.nodes.push(padGain);
      } catch (e) {
        this.ctx = null;
      }
    }
    stop() {
      try {
        if (this.ctx) {
          const ctx = this.ctx;
          const now = ctx.currentTime;
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.35, now);
          g.gain.linearRampToValueAtTime(0.0001, now + 0.8);
          g.connect(ctx.destination);
          if (ctx.state === "running") {
            const t = setTimeout(() => { ctx.close(); }, 900);
            this.nodes.forEach((n) => { try { n.disconnect(); } catch (e) {} });
            setTimeout(() => { try { ctx.close(); } catch (e) {} clearTimeout(t); }, 900);
          }
        }
      } catch (e) { this.ctx = null; }
    }
  }

  // ---------------- Menu / options wiring ----------------
  function wireUI() {
    $("btn-play").addEventListener("click", () => startGame());

    $("btn-controls").addEventListener("click", () => {
      $("menu").classList.add("hidden");
      $("controls-screen").classList.remove("hidden");
    });
    $("btn-controls-back").addEventListener("click", () => {
      $("controls-screen").classList.add("hidden");
      $("menu").classList.remove("hidden");
    });

    $("btn-options").addEventListener("click", () => {
      $("menu").classList.add("hidden");
      $("options-screen").classList.remove("hidden");
      syncOptionUI();
    });
    $("btn-options-back").addEventListener("click", () => {
      $("options-screen").classList.add("hidden");
      $("menu").classList.remove("hidden");
    });

    // layout segmented
    wireSegmented("opt-layout", (v) => { Settings.layout = v; });
    wireSegmented("opt-mode", (v) => { Settings.mode = v; updateModeLabel(); });
    wireSegmented("opt-audio", (v) => {
      Settings.audio = v === "on";
      if (ambience) { Settings.audio ? ambience.start() : ambience.stop(); }
    });

    // sliders
    wireSlider("opt-fov", "fov-val", (v) => {
      Settings.fov = v;
      camera.fov = v;
      camera.updateProjectionMatrix();
    });
    wireSlider("opt-rd", "rd-val", (v) => {
      Settings.renderDist = v;
      if (world) applyFog();
    });
    wireSlider("opt-sens", "sens-val", (v) => { Settings.sensitivity = v; });

    buildHotbar();
    buildInventory();
  }

  function wireSegmented(id, onSelect) {
    const wrap = $(id);
    wrap.querySelectorAll(".seg").forEach((btn) => {
      btn.addEventListener("click", () => {
        wrap.querySelectorAll(".seg").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        onSelect(btn.dataset.value);
      });
    });
  }

  function wireSlider(id, valId, onChange) {
    const input = $(id);
    const label = $(valId);
    const update = () => {
      const v = parseFloat(input.value);
      label.textContent = input.id === "opt-rd" ? v : (input.id === "opt-sens" ? v.toFixed(1) : v);
      onChange(v);
    };
    input.addEventListener("input", update);
    update();
  }

  function syncOptionUI() {
    const layout = $("opt-layout");
    layout.querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.value === Settings.layout));
    const mode = $("opt-mode");
    mode.querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.value === Settings.mode));
    const audio = $("opt-audio");
    audio.querySelectorAll(".seg").forEach((b) => b.classList.toggle("active", b.dataset.value === (Settings.audio ? "on" : "off")));
    $("opt-fov").value = Settings.fov;
    $("fov-val").textContent = Settings.fov;
    $("opt-rd").value = Settings.renderDist;
    $("rd-val").textContent = Settings.renderDist;
    $("opt-sens").value = Settings.sensitivity;
    $("sens-val").textContent = Settings.sensitivity.toFixed(1);
  }

  // ---------------- Main loop ----------------
  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (dt > 0) dtAvg = dtAvg * 0.9 + dt * 0.1;

    if (playing && player && world) {
      world.rebuildDirty();
      if (document.pointerLockElement === renderer.domElement) {
        player.update(dt);
        streamChunks(dt);
        breakCooldown -= dt;
        updateClouds(dt);
      }
      updateHighlight();
      updateDebug();
    }
    renderer.render(scene, camera);
  }

  // ---------------- Boot ----------------
  initScene();
  wireUI();
  requestAnimationFrame(loop);
})();