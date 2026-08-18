// First-person player controller: pointer-look, AABB physics,
// walking / sprinting / jumping / flying / swimming.

class Player {
  constructor(camera, world, settings) {
    this.camera = camera;
    this.world = world;
    this.settings = settings; // { layout: 'wasd'|'zqsd', sensitivity, fov }

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;

    this.width = 0.6;
    this.height = 1.8;
    this.eye = 1.62;

    this.grounded = false;
    this.flying = false;
    this.onGround = false;
    this.underWater = false;

    this.keys = {};
    this.sprintKey = false;
    this.lastSpace = 0;

    this.walkSpeed = 4.3;
    this.sprintMult = 1.35;
    this.flySpeed = 11.0;
    this.jumpVel = 8.2;
    this.gravity = 24;
    this.sneak = false;

    document.addEventListener("keydown", (e) => this.onKey(e, true));
    document.addEventListener("keyup", (e) => this.onKey(e, false));
  }

  keyCode() {
    const l = this.settings.layout;
    const map = {
      forward: ["KeyW", "KeyZ"][l === "zqsd" ? 1 : 0],
      left: ["KeyA", "KeyQ"][l === "zqsd" ? 1 : 0],
      back: "KeyS",
      right: "KeyD",
    };
    return map;
  }

  onKey(e, down) {
    const code = e.code;
    if (code === "Space" && down && !e.repeat) {
      const now = performance.now();
      if (now - this.lastSpace < 300) {
        this.toggleFly();
        this.lastSpace = 0;
      } else this.lastSpace = now;
    }
    this.keys[code] = down;
    if (code === "ShiftLeft") this.sneak = down;
    if (code === "ControlLeft") this.sprintKey = down;
  }

  toggleFly() {
    if (this.settings.mode !== "creative") return;
    this.flying = !this.flying;
    if (this.flying) this.vel.y = 0;
    else this.vel.y = 0;
  }

  spawn(x, y, z, yaw) {
    this.pos.set(x, y, z);
    this.yaw = yaw;
  }

  isInsideBlock(x, y, z) {
    return this.world.isSolid(Math.floor(x), Math.floor(y), Math.floor(z));
  }

  collideAxis(axis, delta) {
    if (delta === 0) return;
    let pos = this.pos;
    const half = this.width / 2;
    pos[axis] += delta;

    const minX = Math.floor(pos.x - half), maxX = Math.floor(pos.x + half);
    const minY = Math.floor(pos.y), maxY = Math.floor(pos.y + this.height);
    const minZ = Math.floor(pos.z - half), maxZ = Math.floor(pos.z + half);

    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (this.world.isSolid(bx, by, bz)) {
            if (axis === "x") {
              if (delta > 0) pos.x = bx - half - 0.001;
              else pos.x = bx + 1 + half + 0.001;
              this.vel.x = 0;
            } else if (axis === "y") {
              if (delta > 0) { pos.y = by - this.height - 0.001; this.vel.y = 0; }
              else { pos.y = by + 1 + 0.001; this.vel.y = 0; this.onGround = true; }
            } else {
              if (delta > 0) pos.z = bz - half - 0.001;
              else pos.z = bz + 1 + half + 0.001;
              this.vel.z = 0;
            }
            return;
          }
        }
      }
    }
  }

  isTouchingWater() {
    const hx = this.pos.x, hy = this.pos.y + 0.2, hz = this.pos.z;
    const id = this.world.getBlock(Math.floor(hx), Math.floor(hy), Math.floor(hz));
    return id === Block.WATER || id === Block.LAVA;
  }

  update(dt) {
    const cam = this.camera;
    const speed = this.flying
      ? this.flySpeed
      : this.walkSpeed * (this.sprintKey ? this.sprintMult : 1) * (this.sneak ? 0.45 : 1);

    const k = this.keyCode();
    let fwd = 0, side = 0;
    if (this.keys[k.forward]) fwd += 1;
    if (this.keys[k.back]) fwd -= 1;
    if (this.keys[k.left]) side -= 1;
    if (this.keys[k.right]) side += 1;

    // direction from yaw
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let dx = (-sin * fwd + cos * side);
    let dz = (-cos * fwd - sin * side);
    const len = Math.hypot(dx, dz);
    if (len > 0) { dx /= len; dz /= len; }

    if (this.flying) {
      // fly: horizontal + vertical via space/shift
      let vy = 0;
      if (this.keys["Space"]) vy += 1;
      if (this.keys["ShiftLeft"]) vy -= 1;
      this.vel.x = dx * speed;
      this.vel.z = dz * speed;
      this.vel.y = vy * speed * 0.8;
      if (this.sprintKey) {
        this.vel.multiplyScalar(1.5);
      }
      this.collideAxis("x", this.vel.x * dt);
      this.collideAxis("y", this.vel.y * dt);
      this.collideAxis("z", this.vel.z * dt);
    } else {
      // walking physics
      this.onGround = false;
      this.vel.x = dx * speed;
      this.vel.z = dz * speed;
      this.vel.y -= this.gravity * dt;
      if (this.vel.y < -50) this.vel.y = -50;

      this.collideAxis("x", this.vel.x * dt);
      this.collideAxis("z", this.vel.z * dt);
      this.collideAxis("y", this.vel.y * dt);

      if (this.keys["Space"] && this.onGround) {
        this.vel.y = this.jumpVel;
        this.onGround = false;
      }
    }

    // swimming
    if (this.isTouchingWater() && !this.flying) {
      this.vel.y -= this.gravity * dt * 0.15;
      if (this.keys["Space"]) this.vel.y = 4;
      this.vel.y = Math.min(this.vel.y, 2.5);
    }

    this.grounded = this.onGround;

    cam.position.set(this.pos.x, this.pos.y + this.eye, this.pos.z);
    cam.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }

  addLook(dx, dy) {
    this.yaw -= dx * this.settings.sensitivity * 0.0022;
    this.pitch -= dy * this.settings.sensitivity * 0.0022;
    const lim = Math.PI / 2 - 0.001;
    this.pitch = Math.max(-lim, Math.min(lim, this.pitch));
  }

  // returns AABB corners for ray/block-overlap tests
  overlapsBlock(bx, by, bz) {
    const half = this.width / 2;
    return bx + 1 > this.pos.x - half && bx < this.pos.x + half &&
      by + 1 > this.pos.y && by < this.pos.y + this.height &&
      bz + 1 > this.pos.z - half && bz < this.pos.z + half;
  }
}
