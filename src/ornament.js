import * as THREE from 'three';

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);
const easeOutCubic = t => 1 - Math.pow(1 - t, 3);
const easeOutBounce = t => {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};

export class Ornament {
  constructor({ key, member, home, size, top, drop, previous }) {
    this.key = key;
    this.member = member;
    this.top = top;
    this.size = size;
    this.angle = home.angle;
    this.hx = home.x; this.hy = home.y; this.hz = home.z;
    this.homeR = Math.hypot(home.x, home.z);
    this.page = 0; this.instance = 0;
    this.quat = new THREE.Quaternion();
    this.groundQuat = new THREE.Quaternion();
    this.groundQuat.setFromAxisAngle(X, rand(-0.8, -0.55)).multiply(_q.setFromAxisAngle(Y, Math.random() * Math.PI * 2));
    this.phase = Math.random() * Math.PI * 2;
    this.fuse = 0.06 + Math.random() * 0.6 + (top ? 0.12 : 0) + size * 0.2;
    this.returnDelay = 0.45 + Math.random() * 0.5 + (top ? 0.18 : 0);
    this.tx = rand(-2.5, 2.5); this.ty = rand(-4, 4); this.tz = rand(-2.5, 2.5);
    this.state = 'attached';
    this.t = 0; this.hot = 0; this.bounces = 0;
    this.x = this.hx; this.y = this.hy; this.z = this.hz;
    this.vx = 0; this.vy = 0; this.vz = 0;
    if (previous) {
      for (const k of ['state', 'x', 'y', 'z', 'vx', 'vy', 'vz', 't', 'hot', 'bounces', 'returnDelay', 'groundQuat', 'tx', 'ty', 'tz']) {
        if (previous[k] !== undefined) this[k] = previous[k];
      }
      this.quat.copy(previous.quat);
      if (this.state === 'returning') this.returnFrom = previous.returnFrom;
    } else if (drop) {
      this.state = 'dropping';
      this.x = this.hx; this.y = this.hy + 2.6; this.z = this.hz;
      this.t = 0;
    }
    if (this.state === 'returning') this.returnFrom = previous?.returnFrom || { x: this.x, y: this.y, z: this.z };
  }

  setHome(home, size, top) {
    this.angle = home.angle;
    this.hx = home.x; this.hy = home.y; this.hz = home.z;
    this.homeR = Math.hypot(home.x, home.z);
    this.size = size;
    this.top = top;
  }

  world(rot, out) {
    if (this.state === 'attached' || this.state === 'dropping') {
      const c = Math.cos(rot), s = Math.sin(rot);
      return out.set(this.x * c + this.z * s, this.y, -this.x * s + this.z * c);
    }
    return out.set(this.x, this.y, this.z);
  }

  homeWorld(rot, out) {
    const c = Math.cos(rot), s = Math.sin(rot);
    return out.set(this.hx * c + this.hz * s, this.hy, -this.hx * s + this.hz * c);
  }

  faceWorld(rot) {
    const a = this.angle + rot;
    this.quat.setFromEuler(_e.set(0, a, 0));
    return this.quat;
  }

  detach(rot, spin) {
    if (this.state === 'flying' || this.state === 'returning') return;
    const c = Math.cos(rot), s = Math.sin(rot);
    let wx, wz, wvx, wvz;
    if (this.state === 'attached' || this.state === 'dropping') {
      wx = this.x * c + this.z * s;
      wz = -this.x * s + this.z * c;
      wvx = this.vx * c + this.vz * s;
      wvz = -this.vx * s + this.vz * c;
    } else {
      wx = this.x; wz = this.z; wvx = this.vx; wvz = this.vz;
    }
    const r = Math.hypot(wx, wz) || 0.001;
    const ox = wx / r, oz = wz / r;
    const tang = spin * 0.9;
    this.x = wx; this.z = wz;
    this.vx = wvx + wx * 0 + wz * tang + ox * rand(1.1, 2.6);
    this.vy = Math.max(this.vy, 0) + rand(1.7, 3.6);
    // bias the landing toward the front snow bank, where the camera can see it
    const frontBias = wz < 0.6 ? rand(0.9, 2.1) : rand(0, 0.5);
    this.vz = wvz - wx * tang + oz * rand(1.1, 2.6) + frontBias;
    this.state = 'flying';
    this.t = 0; this.hot = 0; this.bounces = 0;
    // tumble away, then settle propped face-up in the snow at a readable angle
    this.flyFrom = this.quat.clone();
    this.landQuat = new THREE.Quaternion()
      .setFromAxisAngle(X, rand(-0.8, -0.55))
      .multiply(_q.setFromAxisAngle(Y, Math.random() * Math.PI * 2));
    this.groundQuat.copy(this.landQuat);
  }

  startReturn() {
    this.state = 'returning';
    this.returnFrom = { x: this.x, y: this.y, z: this.z };
    this.t = 0;
    this.dur = 0.62 + clamp(Math.hypot(this.x - this.hx, this.z - this.hz) / 12, 0, 0.7);
    this.vx = this.vy = this.vz = 0;
  }

  update(dt, ctx) {
    const { rot, spin, dW, time, calm } = ctx;
    if (this.state === 'attached') {
      this.updateAttached(dt, ctx);
      if (Math.abs(spin) > 8.5) {
        this.hot += dt * Math.min(3.2, Math.max(0, (Math.abs(spin) - 8) / 5.5));
        if (this.hot > this.fuse) this.detach(rot, spin);
      } else {
        this.hot = Math.max(0, this.hot - dt * 1.5);
      }
      return;
    }
    if (this.state === 'dropping') {
      this.t = Math.min(1, this.t + dt / 0.85);
      const k = easeOutBounce(this.t);
      const c = Math.cos(rot), s = Math.sin(rot);
      this.x = this.hx; this.z = this.hz;
      this.y = this.hy + (1 - k) * 2.6;
      this.faceWorld(rot);
      this.x = this.hx * c + this.hz * s;
      this.z = -this.hx * s + this.hz * c;
      if (this.t >= 1) {
        this.state = 'attached';
        this.x = this.hx; this.y = this.hy + 0.04; this.z = this.hz;
        this.vx = 0; this.vy = -0.7; this.vz = 0;
        this.hot = 0;
      }
      return;
    }
    if (this.state === 'flying') {
      this.vy -= 9.8 * dt;
      const drag = Math.exp(-0.22 * dt);
      this.vx *= drag; this.vy *= drag; this.vz *= drag;
      this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
      this.t += dt;
      // tumble on the way out, then line up face-up before it hits the snow
      if (!this.flyFrom) { this.flyFrom = this.quat.clone(); this.landQuat = this.groundQuat.clone(); }
      const k = clamp(this.t / 1.05, 0, 1);
      this.quat.copy(this.flyFrom).slerp(this.landQuat, easeOutCubic(k));
      this.quat.multiply(_q2.setFromAxisAngle(X, (1 - easeOutCubic(k)) * 1.7));
      // presents
      for (const b of ctx.colliders || []) {
        const ex = b.hx + this.size * 0.4, ey = b.hy + this.size * 0.4, ez = b.hz + this.size * 0.4;
        const dx = this.x - b.x, dy = this.y - b.y, dz = this.z - b.z;
        if (Math.abs(dx) < ex && Math.abs(dy) < ey && Math.abs(dz) < ez) {
          const px = ex - Math.abs(dx), py = ey - Math.abs(dy), pz = ez - Math.abs(dz);
          if (py <= px && py <= pz) {
            this.y = b.y + Math.sign(dy || 1) * ey;
            this.vy = Math.abs(this.vy) * 0.45 + 0.6;
            this.vx *= 0.8; this.vz *= 0.8;
          } else if (px <= pz) {
            this.x = b.x + Math.sign(dx || 1) * ex;
            this.vx = Math.sign(dx || 1) * Math.abs(this.vx) * 0.55;
            this.vy *= 0.85;
          } else {
            this.z = b.z + Math.sign(dz || 1) * ez;
            this.vz = Math.sign(dz || 1) * Math.abs(this.vz) * 0.55;
            this.vy *= 0.85;
          }
          this.bounces++;
          if (ctx.onPuff) ctx.onPuff(this.x, this.y, this.z, 0.7);
        }
      }
      const floor = 0.04 + this.size * 0.045;
      if (this.y <= floor) {
        this.y = floor;
        if (this.vy < -2 && this.bounces < 4) {
          this.vy *= -0.34;
          this.vx *= 0.7; this.vz *= 0.7;
          this.bounces++;
          if (ctx.onPuff) ctx.onPuff(this.x, this.y, this.z, 1);
        } else {
          this.state = 'grounded';
          this.t = 0;
          this.vx = this.vy = this.vz = 0;
          if (ctx.onPuff) ctx.onPuff(this.x, this.y, this.z, 0.9);
        }
      }
      return;
    }
    if (this.state === 'grounded') {
      this.t += dt;
      this.quat.slerp(this.groundQuat, 1 - Math.exp(-11 * dt));
      if (Math.abs(spin) > 8.5) this.detach(rot, spin);
      else if (calm > this.returnDelay) this.startReturn();
      return;
    }
    if (this.state === 'returning') {
      if (Math.abs(spin) > 8.5) { this.detach(rot, spin); return; }
      this.t = Math.min(1, this.t + dt / this.dur);
      const e = easeOutCubic(this.t);
      const c = Math.cos(rot), s = Math.sin(rot);
      const hx = this.hx * c + this.hz * s;
      const hz = -this.hx * s + this.hz * c;
      const dist = Math.hypot(hx - this.returnFrom.x, hz - this.returnFrom.z);
      const midX = (this.returnFrom.x + hx) / 2;
      const midY = Math.max(this.returnFrom.y, this.hy) + 1.8 + dist * 0.12;
      const midZ = (this.returnFrom.z + hz) / 2;
      const a = 1 - e;
      this.x = a * a * this.returnFrom.x + 2 * a * e * midX + e * e * hx;
      this.y = a * a * this.returnFrom.y + 2 * a * e * midY + e * e * this.hy;
      this.z = a * a * this.returnFrom.z + 2 * a * e * midZ + e * e * hz;
      this.faceWorld(rot);
      this.quat.slerp(_q2.copy(this.quat), 0);
      if (this.t >= 1) {
        this.state = 'attached';
        this.x = this.hx; this.y = this.hy + 0.3; this.z = this.hz;
        this.vx = 0; this.vy = -0.9; this.vz = 0;
        this.hot = 0;
      }
    }
  }

  updateAttached(dt, ctx) {
    const { spin, dW, rot, time } = ctx;
    const speed = Math.abs(spin);
    const sinA = Math.sin(this.angle), cosA = Math.cos(this.angle);
    const cf = clamp(spin * spin * this.homeR * 0.065, 0, 18);
    const lag = clamp(-dW * this.homeR * 0.03, -14, 14);
    const lift = clamp(speed * speed * 0.009, 0, 0.9);
    const phase = Math.sin(time * 1.35 + this.phase) * 0.009;
    const k = 26, c = 5.4;
    const targetY = this.hy + phase;
    const steps = 2, h = dt / steps;
    for (let i = 0; i < steps; i++) {
      const ox = this.x - this.hx, oy = this.y - targetY, oz = this.z - this.hz;
      const ax = -k * ox - c * this.vx + sinA * cf + cosA * lag;
      const ay = -k * oy - c * this.vy + lift;
      const az = -k * oz - c * this.vz + cosA * cf - sinA * lag;
      this.vx += ax * h; this.vy += ay * h; this.vz += az * h;
      this.x += this.vx * h; this.y += this.vy * h; this.z += this.vz * h;
    }
    const off = Math.hypot(this.x - this.hx, this.z - this.hz);
    if (off > 0.5) {
      const s = 0.5 / off;
      this.x = this.hx + (this.x - this.hx) * s;
      this.z = this.hz + (this.z - this.hz) * s;
      this.vx *= 0.45; this.vz *= 0.45;
    }
    if (this.y < this.hy - 0.45) this.y = this.hy - 0.45;
    if (this.y > this.hy + 0.45) this.y = this.hy + 0.45;
    // Ornaments mostly face the person looking at them. When the tree is really
    // moving they turn outward, so the spin reads as a spin.
    const outward = Math.atan2(Math.sin(this.angle + rot), Math.cos(this.angle + rot));
    const sideOn = clamp(speed / 7, 0, 1);
    const yaw = outward * (0.14 + 0.55 * sideOn);
    const tiltZ = clamp((this.x - this.hx) * 0.9 + speed * 0.006, -0.4, 0.4);
    const tiltX = clamp(-(this.z - this.hz) * 0.8, -0.35, 0.35);
    // lean slightly back so discs stay round from the raised diorama camera
    this.quat.setFromEuler(_e.set(tiltX * 0.6 - 0.16, yaw, tiltZ * 0.6, 'YXZ'));
  }
}
