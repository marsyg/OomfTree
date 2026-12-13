import * as THREE from 'three';
import { SKIES, TREES, LIGHTS, DEFAULT_LOOK, MAX_TOP, tiersFor } from '../looks.js';
import { FaceAtlas } from './faces.js';
import { Ornament } from './ornament.js';
import { buildTier, makeTopper, makeLights, glowTexture, flakeTexture, tagTexture } from './geo.js';

const H = 8.75;          // top of the canopy
const BASE_Y = 0.42;
const MAX_R = 2.55;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const radiusAt = y => {
  const t = clamp((y - BASE_Y) / (H - BASE_Y), 0, 1);
  return MAX_R * Math.pow(1 - t, 0.9) + 0.24;
};

// ------------------------------------------------------------------ faces shader

const VERT = `
  attribute vec3 aMeta;       // u0, v0, top
  varying vec2 vUv;
  varying vec3 vCell;
  varying vec3 vN;
  void main() {
    vUv = uv;
    vCell = aMeta;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
    gl_Position = projectionMatrix * mv;
  }
`;

const FRAGMENT = `
  precision highp float;
  uniform sampler2D map;
  varying vec2 vUv;
  varying vec3 vCell;
  varying vec3 vN;
  void main() {
    vec2 uv = vUv;
    float d = length(uv - 0.5) * 2.0;
    if (d > 0.985) discard;
    float top = vCell.z;
    vec4 tex = texture2D(map, vCell.xy + (uv * 0.995 + 0.0025) * 0.0625);
    vec3 col = tex.rgb;
    float light = 0.84 + 0.16 * max(0.0, dot(normalize(vN), normalize(vec3(-0.35, 0.55, 0.75))));
    col *= light;
    // soft white edge, gold for the top row
    vec3 rim = mix(vec3(0.99, 0.98, 0.99), vec3(1.0, 0.78, 0.22), top);
    float ring = smoothstep(0.835, 0.875, d) * (1.0 - smoothstep(0.955, 0.99, d));
    col = mix(col, rim, ring);
    if (top > 0.5) col += rim * smoothstep(0.86, 0.98, d) * 0.28;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function makeFaceMaterial(page) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: page.texture } },
    vertexShader: VERT,
    fragmentShader: FRAGMENT,
    side: THREE.DoubleSide,
  });
}

// ------------------------------------------------------------------ presents

function presentMesh(color, size, logo) {
  const g = new THREE.Group();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(size, size * 0.86, size * 0.86),
    new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.02 }),
  );
  box.position.y = size * 0.43;
  g.add(box);
  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(size * 1.06, size * 0.16, size * 0.94),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5 }),
  );
  lid.position.y = size * 0.86;
  g.add(lid);
  const ribbon = new THREE.MeshStandardMaterial({ color: '#fff4e0', roughness: 0.45 });
  const r1 = new THREE.Mesh(new THREE.BoxGeometry(size * 0.17, size * 0.88, size * 0.9), ribbon);
  r1.position.y = size * 0.43; g.add(r1);
  const r2 = new THREE.Mesh(new THREE.BoxGeometry(size * 1.07, size * 0.88, size * 0.16), ribbon);
  r2.position.y = size * 0.43; g.add(r2);
  const knot = new THREE.Mesh(new THREE.TorusGeometry(size * 0.16, size * 0.05, 6, 14), ribbon);
  knot.position.y = size * 0.95; knot.rotation.x = Math.PI / 2; g.add(knot);
  for (const s of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(size * 0.12, size * 0.042, 6, 12), ribbon);
    loop.position.set(s * size * 0.14, size * 0.98, 0);
    loop.rotation.set(Math.PI / 2, 0, s * 0.7);
    g.add(loop);
  }
  if (logo) {
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(size * 0.52, size * 0.52),
      new THREE.MeshBasicMaterial({ map: logo, transparent: true, depthWrite: false }),
    );
    label.position.set(0, size * 0.46, size * 0.436);
    g.add(label);
  }
  return g;
}

function emptyTag() {
  const group = new THREE.Group();
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.16, 0.58),
    new THREE.MeshBasicMaterial({ map: tagTexture(), transparent: true, depthWrite: false }),
  );
  plane.position.y = 0;
  group.add(plane);
  return group;
}

// ------------------------------------------------------------------ scene

export class TreeScene {
  constructor(canvas, { demo = false, reduced = false } = {}) {
    this.canvas = canvas;
    this.demo = demo;
    this.reduced = reduced;
    this.look = DEFAULT_LOOK;
    this.members = [];
    this.treeId = null;
    this.ornaments = new Map();
    this.atlas = new FaceAtlas();
    this.rot = 0;
    this.spin = 0;
    this.dragging = false;
    this.calm = 10;
    this.time = 0;
    this.topSlots = MAX_TOP;
    this.showEmpty = false;
    this.sponsors = [];
    this.onFace = null;
    this.onPresent = null;
    this.onEmpty = null;
    this.presentGroups = [];
    this.raf = 0;
    this.running = true;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearAlpha(0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 90);

    this.hemi = new THREE.HemisphereLight('#cfe3ff', '#ffffff', 1.05);
    this.scene.add(this.hemi);
    this.key = new THREE.DirectionalLight('#fff2d8', 2.1);
    this.key.position.set(-5, 9, 7);
    this.scene.add(this.key);
    this.fill = new THREE.DirectionalLight('#b9c9ff', 0.55);
    this.fill.position.set(5, 3, -6);
    this.scene.add(this.fill);

    this.treeGroup = new THREE.Group();
    this.scene.add(this.treeGroup);
    this.tierGroup = new THREE.Group();
    this.treeGroup.add(this.tierGroup);
    this.lightsGroup = new THREE.Group();
    this.treeGroup.add(this.lightsGroup);
    this.topperGroup = new THREE.Group();
    this.treeGroup.add(this.topperGroup);
    this.slotGroup = new THREE.Group();
    this.treeGroup.add(this.slotGroup);

    this.faceGroup = new THREE.Group();
    this.scene.add(this.faceGroup);
    this.meshes = [];

    this.buildGround();
    this.buildTrunk();
    this.buildSnowfall();
    this.rebuildTree();
    this.buildPresents();

    this.bindInput();
    this.resize();
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);

    this.visHandler = () => {
      this.running = !document.hidden;
      if (this.running) this.raf = requestAnimationFrame(this.loop);
    };
    document.addEventListener('visibilitychange', this.visHandler);
  }

  // ---------------------------------------------------------------- build bits

  buildGround() {
    // a real sky behind the tree, so saved pictures keep the same sky as the page
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4; skyCanvas.height = 256;
    this.skyCanvas = skyCanvas;
    const skyTex = new THREE.CanvasTexture(skyCanvas);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    const skyPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(240, 64),
      new THREE.MeshBasicMaterial({ map: skyTex, depthWrite: false, depthTest: false }),
    );
    skyPlane.position.set(0, 6.5, -60);
    skyPlane.renderOrder = -100;
    this.skyPlane = skyPlane;
    this.scene.add(skyPlane);

    const fade = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(128, 128, 12, 128, 128, 128);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.52, 'rgba(255,255,255,1)');
      g.addColorStop(0.8, 'rgba(255,255,255,.55)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    this.groundFade = fade;
    const snow = new THREE.Mesh(
      new THREE.CircleGeometry(30, 48),
      new THREE.MeshStandardMaterial({
        color: '#ffffff', roughness: 0.96, metalness: 0, emissive: '#e6ecff', emissiveIntensity: 0.22,
        map: fade, transparent: true, depthWrite: false,
      }),
    );
    snow.rotation.x = -Math.PI / 2;
    snow.position.y = -0.02;
    snow.renderOrder = -1;
    this.ground = snow;
    this.scene.add(snow);

    const shadowTex = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(128, 128, 10, 128, 128, 126);
      g.addColorStop(0, 'rgba(42,22,80,.38)');
      g.addColorStop(0.55, 'rgba(42,22,80,.16)');
      g.addColorStop(1, 'rgba(42,22,80,0)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(4.4, 30),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.005;
    this.scene.add(shadow);

    // a low bank of snow in front of the tree for the presents to sit on
    const bank = new THREE.Mesh(
      new THREE.SphereGeometry(1, 22, 12),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.97, emissive: '#e6ecff', emissiveIntensity: 0.2 }),
    );
    bank.position.set(0, 0.02, 2.7);
    bank.scale.set(3.0, 0.5, 1.3);
    this.scene.add(bank);

    // a few soft drifts so the ground isn't a flat disc
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + 0.4;
      const r = 3.4 + (i % 4) * 1.1;
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(1, 10, 6),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#e6ecff', emissiveIntensity: 0.18 }),
      );
      m.position.set(Math.sin(a) * r, -0.08, Math.cos(a) * r);
      m.scale.set(1.4 + (i % 3) * 0.5, 0.28 + (i % 2) * 0.1, 1.1 + (i % 4) * 0.3);
      m.rotation.y = a;
      this.scene.add(m);
    }
  }

  buildTrunk() {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.34, 0.9, 12),
      new THREE.MeshStandardMaterial({ color: '#7a4a2c', roughness: 0.92 }),
    );
    trunk.position.y = 0.3;
    this.scene.add(trunk);
    this.trunk = trunk;
  }

  buildSnowfall() {
    const n = this.reduced ? 60 : 220;
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = 2 + Math.random() * 12;
      const a = Math.random() * Math.PI * 2;
      pos[i * 3] = Math.sin(a) * r;
      pos[i * 3 + 1] = Math.random() * 12;
      pos[i * 3 + 2] = Math.cos(a) * r;
      seed[i] = 0.35 + Math.random() * 0.9;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.flakeSeed = seed;
    this.snow = new THREE.Points(geo, new THREE.PointsMaterial({
      map: flakeTexture(), size: 0.12, transparent: true, depthWrite: false,
      opacity: 0.85, sizeAttenuation: true,
    }));
    this.snow.frustumCulled = false;
    this.scene.add(this.snow);
  }

  rebuildTree() {
    for (const group of [this.tierGroup, this.lightsGroup, this.topperGroup]) {
      for (const child of group.children) {
        child.traverse?.(c => {
          c.geometry?.dispose?.();
          if (c.material) (Array.isArray(c.material) ? c.material : [c.material]).forEach(m => m.dispose?.());
        });
      }
      group.clear();
    }

    const count = this.members.length || (this.demo ? 25 : 1);
    const tiers = tiersFor(count, 8);
    const tree = TREES[this.look.tree] || TREES.green;
    const seed = 11;
    this.tiers = tiers;
    this.tierData = [];
    const span = H - BASE_Y;
    const step = span / (tiers + 0.2);
    const tierH = step * 1.18;
    for (let k = 0; k < tiers; k++) {
      const yBot = BASE_Y + k * step;
      const yTop = Math.min(H, yBot + tierH);
      const rBot = radiusAt(yBot + 0.08) * 1.04;
      const rTop = Math.max(0.14, radiusAt(yTop) * 0.58);
      const { geo, snow } = buildTier({ rBot, rTop, yBot, yTop, palette: tree, tier: k, seed });
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.82, metalness: 0.02, flatShading: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      this.tierGroup.add(mesh);
      if (snow) {
        const sm = new THREE.Mesh(snow, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, vertexColors: true }));
        this.tierGroup.add(sm);
      }
      this.tierData.push({ yTop, yBot, rTop, rBot, baseR: rBot });
    }

    // close the top of the tree with a proper little peak
    const tipGeo = new THREE.ConeGeometry(0.24, 0.66, 18, 1, false);
    tipGeo.translate(0, H + 0.22, 0);
    const tipMesh = new THREE.Mesh(tipGeo, new THREE.MeshStandardMaterial({
      color: tree[2], roughness: 0.82, metalness: 0.02,
    }));
    this.tierGroup.add(tipMesh);

    const lights = makeLights(this.tierData, this.look.lights, H);
    this.lightsGroup.add(lights);
    this.lights = lights;
    const topper = makeTopper(this.look.topper, tree, H);
    this.topperGroup.add(topper);
    this.topper = topper;

    this.treeGroup.rotation.y = this.rot;
    this.applyLookColors();
  }

  applyLookColors() {
    const sky = SKIES[this.look.sky] || SKIES.dusk;
    document.documentElement.style.setProperty('--sky-top', sky.top);
    document.documentElement.style.setProperty('--sky-mid', sky.mid);
    document.documentElement.style.setProperty('--sky-low', sky.low);
    document.documentElement.style.setProperty('--snow', sky.snow);
    document.documentElement.style.setProperty('--ink', sky.ink);
    this.hemi.color.set(sky.low);
    this.ground.material.color.set(sky.snow);
    if (this.skyCanvas && this.skyPlane) {
      const x = this.skyCanvas.getContext('2d');
      const g = x.createLinearGradient(0, 0, 0, this.skyCanvas.height);
      g.addColorStop(0, sky.top);
      g.addColorStop(0.58, sky.mid);
      g.addColorStop(1, sky.low);
      x.fillStyle = g;
      x.fillRect(0, 0, this.skyCanvas.width, this.skyCanvas.height);
      this.skyPlane.material.map.needsUpdate = true;
    }
  }

  buildPresents() {
    for (const p of this.presentGroups) this.scene.remove(p.group);
    this.presentGroups = [];
    this.colliders = [];
    const spots = [
      { spot: 1, x: 0, z: 3.12, size: 0.96 },
      { spot: 2, x: -1.98, z: 2.86, size: 0.68 },
      { spot: 3, x: 1.98, z: 2.86, size: 0.68 },
    ];
    const colours = ['#ef5d6c', '#3f8fdc', '#7ac47f'];
    for (const s of spots) {
      const sponsor = this.sponsors.find(x => x.spot === s.spot);
      const color = sponsor?.colour || colours[s.spot - 1];
      const group = new THREE.Group();
      const logo = this.logoTexture(sponsor);
      const box = presentMesh(color, s.size, logo);
      group.add(box);
      if (!sponsor) {
        const tag = emptyTag();
        tag.scale.setScalar(s.size * 0.78);
        tag.position.set(0, s.size * 0.47, s.size * 0.455);
        group.add(tag);
      }
      group.position.set(s.x, 0.3, s.z);
      group.rotation.y = s.x === 0 ? 0 : -Math.sign(s.x) * 0.2;
      group.userData = { spot: s.spot, sponsor: sponsor || null, size: s.size };
      this.scene.add(group);
      this.presentGroups.push({ group, spot: s.spot, sponsor, size: s.size });
      this.colliders.push({
        x: s.x, y: s.size * 0.45, z: s.z,
        hx: s.size * 0.6, hy: s.size * 0.48, hz: s.size * 0.6,
      });
    }
  }

  logoTexture(sponsor) {
    if (!sponsor?.logo) return null;
    this.logoCache = this.logoCache || new Map();
    if (this.logoCache.has(sponsor.logo)) return this.logoCache.get(sponsor.logo);
    const tex = new THREE.TextureLoader().load(sponsor.logo, t => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
    });
    this.logoCache.set(sponsor.logo, tex);
    return tex;
  }

  // ---------------------------------------------------------------- data

  setLook(look) {
    const prev = JSON.stringify(this.look);
    this.look = { ...DEFAULT_LOOK, ...look };
    if (prev !== JSON.stringify(this.look)) {
      this.rebuildTree();
      this.buildPresents();
    }
  }

  setSponsors(list) {
    this.sponsors = Array.isArray(list) ? list : [];
    this.buildPresents();
  }

  setMembers(list, { dropKeys = [], owner = false } = {}) {
    const prev = this.members;
    const prevKeys = new Set(prev.map(m => m.key));
    this.members = list.map((m, i) => ({ ...m, key: String(m.id ?? `demo-${i}`) }));
    this.owner = owner;
    this.showEmpty = owner;

    const grew = this.members.length !== prev.length;
    if (grew || this.tierData?.length !== tiersFor(this.members.length, 8)) {
      this.rebuildTree();
    }
    this.layout();
    this.atlas.setMembers(this.members);
    this.syncMeshes();

    // new ornaments drop in; existing ones keep their physics state
    let drops = 0;
    for (const m of this.members) {
      if (!this.ornaments.has(m.key)) {
        const isNew = dropKeys.includes(m.key) || !prevKeys.has(m.key);
        this.ornaments.set(m.key, new Ornament({
          key: m.key, member: m, home: this.homeFor(m), size: this.sizeFor(m),
          top: !!m.top, drop: isNew && (drops++ < 40),
        }));
      } else {
        const o = this.ornaments.get(m.key);
        o.member = m;
        o.top = !!m.top;
        o.setHome(this.homeFor(m), this.sizeFor(m), !!m.top);
      }
    }
    for (const key of [...this.ornaments.keys()]) {
      if (!this.members.some(m => m.key === key)) this.ornaments.delete(key);
    }
    this.buildSlots();
  }

  sizeFor(m) {
    const n = Math.max(1, this.members.length);
    const base = 0.46 + 1.85 / Math.sqrt(n + 6);
    if (!m.top) return base;
    // one gold face can be big; five have to share the crown
    const tops = Math.max(1, Math.min(5, this.members.filter(x => x.top).length));
    return base * (1.24 - 0.055 * tops);
  }

  layout() {
    const body = this.members.filter(m => !m.top);
    const rFor = y => radiusAt(y) * 1.06 + 0.5;
    const placed = new Map();

    // a nearly empty tree: put the few faces right where you can see them
    if (body.length <= 3) {
      const ys = body.length === 1 ? [3.3] : body.length === 2 ? [2.4, 4.3] : [1.95, 3.35, 4.75];
      body.forEach((m, i) => {
        const a = body.length === 1 ? 0 : (i - (body.length - 1) / 2) * 0.62;
        const y = ys[i];
        placed.set(m.key, { x: Math.sin(a) * rFor(y), y, z: Math.cos(a) * rFor(y), angle: a });
      });
    } else {
      const rows = clamp(Math.ceil(body.length / 5), 2, 20);
      const shortTree = body.length <= 8;
      const yLo = shortTree ? 1.85 : 1.32;
      const yHi = H - 2.55;

      // distribute the body over rings, wider rings get more faces
      const heights = [], weights = [];
      for (let i = 0; i < rows; i++) {
        const y = rows === 1 ? (yLo + yHi) / 2 : yLo + (i / (rows - 1)) * (yHi - yLo);
        heights.push(y);
        weights.push(rFor(y));
      }
      const totalW = weights.reduce((a, b) => a + b, 0) || 1;
      const counts = weights.map(w => Math.floor((w / totalW) * body.length));
      let left = body.length - counts.reduce((a, b) => a + b, 0);
      for (let i = 0; left > 0; i = (i + 1) % rows, left--) counts[i]++;

      let idx = 0;
      for (let r = 0; r < rows; r++) {
        const cnt = counts[r], y = heights[r];
        const r0 = rFor(y);
        const off = r * 0.9 + (r % 2 ? 0.5 : 0);
        const span = cnt <= 3 ? 1.4 : cnt <= 5 ? 2.1 : Math.PI * 2;
        const base = span < 6.2 ? -span / 2 : off;
        for (let i = 0; i < cnt && idx < body.length; i++, idx++) {
          const a = base + ((i + 0.5) / Math.max(1, cnt)) * span;
          placed.set(body[idx].key, { x: Math.sin(a) * r0, y, z: Math.cos(a) * r0, angle: a });
        }
      }
    }

    // top rows sit in a wide, shallow crown round the shoulders of the tree
    const tops = this.members.filter(m => m.top).slice(0, MAX_TOP);
    const slotY = H - 1.85;
    const ids = this.members.map(m => m.key);
    const slotR = radiusAt(slotY) + 0.62;
    const topSlots = [];
    for (let i = 0; i < MAX_TOP; i++) {
      const u = MAX_TOP === 1 ? 0.5 : i / (MAX_TOP - 1);
      const a = (u - 0.5) * 2.1;
      topSlots.push({ x: Math.sin(a) * slotR, y: slotY, z: Math.cos(a) * slotR, angle: a });
    }
    this.topSlotsData = topSlots;
    tops.forEach((m, i) => {
      const s = topSlots[i];
      if (s) placed.set(m.key, s);
    });
    this.placed = placed;
    this.order = ids;

    // anything that didn't get a spot (shouldn't happen) parks at the back
    for (const m of this.members) {
      if (!placed.has(m.key)) {
        const a = Math.random() * Math.PI * 2;
        placed.set(m.key, { x: Math.sin(a) * 1.2, y: H * 0.6, z: Math.cos(a) * 1.2, angle: a });
      }
    }
  }

  homeFor(m) {
    const p = this.placed.get(m.key) || { x: 1, y: H / 2, z: 0, angle: 0 };
    return { angle: p.angle, x: p.x, y: p.y, z: p.z };
  }

  buildSlots() {
    while (this.slotGroup.children.length) {
      const c = this.slotGroup.children.pop();
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    if (!this.showEmpty) return;
    const filled = this.members.filter(m => m.top).length;
    const slots = this.topSlotsData || [];
    for (let i = filled; i < MAX_TOP; i++) {
      const s = slots[i];
      if (!s) continue;
      const g = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.3, 0.026, 8, 34),
        new THREE.MeshStandardMaterial({ color: '#ffd24d', emissive: '#b87a09', emissiveIntensity: 0.4, roughness: 0.35, metalness: 0.45 }),
      );
      g.add(ring);
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = s.angle * 0.45;
      g.userData = { empty: true };
      this.slotGroup.add(g);
    }
  }

  syncMeshes() {
    // one instanced mesh per atlas page, 256 faces a page
    while (this.meshes.length < this.atlas.pages.length) {
      const page = this.atlas.pages[this.meshes.length];
      const n = 256;
      const geo = new THREE.PlaneGeometry(1, 1);
      const meta = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      meta.setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('aMeta', meta);
      const mesh = new THREE.InstancedMesh(geo, makeFaceMaterial(page), n);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.userData.page = this.meshes.length;
      this.faceGroup.add(mesh);
      this.meshes.push(mesh);
      const idx = this.meshes.length - 1;
      this.atlas.pages.forEach((p, i) => { if (this.meshes[i]) this.meshes[i].material.uniforms.map.value = p.texture; });
    }
    for (let i = this.meshes.length - 1; i >= this.atlas.pages.length; i--) {
      this.faceGroup.remove(this.meshes[i]);
      this.meshes[i].geometry.dispose();
      this.meshes[i].material.dispose();
      this.meshes.splice(i, 1);
    }
    for (const mesh of this.meshes) {
      const page = this.atlas.pages[mesh.userData.page];
      if (page) mesh.material.uniforms.map.value = page.texture;
    }
  }

  // ---------------------------------------------------------------- input

  bindInput() {
    const c = this.canvas;
    let id = null, lastX = 0, lastY = 0, moved = 0, startT = 0, vel = 0, lastT = 0, grabbed = false;

    const down = e => {
      if (id !== null) return;
      id = e.pointerId;
      grabbed = true;
      moved = 0;
      vel = 0;
      lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
      startT = lastT;
      this.dragging = true;
      this.dragTilt = 0;
      c.setPointerCapture?.(id);
    };
    const move = e => {
      if (id !== e.pointerId) return;
      const now = performance.now();
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      lastX = e.clientX; lastY = e.clientY;
      moved += Math.abs(dx) + Math.abs(dy);
      const dt = Math.max(8, now - lastT) / 1000;
      lastT = now;
      if (e.pointerType === 'mouse' && e.buttons === 0) return;
      this.rot += dx * 0.0062;
      vel = clamp((dx * 0.0062) / dt, -34, 34);
      this.spin = vel;
      this.calm = 0;
      this.dragTilt = clamp(this.dragTilt - dy * 0.0008, -0.12, 0.12);
      if (moved > 6 && e.cancelable) e.preventDefault();
    };
    const up = e => {
      if (id !== e.pointerId) return;
      const quick = performance.now() - startT;
      id = null;
      this.dragging = false;
      c.releasePointerCapture?.(e.pointerId);
      if (moved < 9 && quick < 600) {
        this.pick(e.clientX, e.clientY);
        this.spin = 0;
        return;
      }
      this.spin = clamp(vel, -34, 34);
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move, { passive: false });
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', e => { if (id === e.pointerId) { id = null; this.dragging = false; } });
    c.addEventListener('wheel', e => {
      e.preventDefault();
      this.spin = clamp(this.spin + Math.sign(e.deltaY) * 3.2, -34, 34);
      this.calm = 0;
    }, { passive: false });
    c.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft') { this.spin = clamp(this.spin - 2.5, -34, 34); this.calm = 0; e.preventDefault(); }
      if (e.key === 'ArrowRight') { this.spin = clamp(this.spin + 2.5, -34, 34); this.calm = 0; e.preventDefault(); }
      if (e.key === ' ' || e.key === 'Enter') { this.spinKick(); e.preventDefault(); }
    });
  }

  spinKick() {
    this.spin = clamp(this.spin + 7.6, -34, 34);
    this.calm = 0;
  }

  kickHard() {
    this.spin = 21;
    this.calm = 0;
  }

  // Render one frame at an exact size (for sharing) without touching the page.
  renderAt(width, height) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    const boxH = 9.35, boxW = 6.35;
    const pad = width / height > 0.9 ? 1.3 : 1.18;
    const visH = Math.max(boxH, boxW / (width / height)) * pad;
    const dist = (visH / 2) / Math.tan((this.camera.fov / 2) * Math.PI / 180);
    this.camera.position.set(0, 6.9, dist);
    this.camera.lookAt(0, 5.5, 0);
    this.camera.updateProjectionMatrix();
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement;
  }

  pick(cx, cy) {
    const rect = this.canvas.getBoundingClientRect();
    const p = new THREE.Vector2(
      ((cx - rect.left) / rect.width) * 2 - 1,
      -((cy - rect.top) / rect.height) * 2 + 1,
    );
    const ray = new THREE.Raycaster();
    ray.setFromCamera(p, this.camera);
    const targets = [...this.faceGroup.children, ...this.presentGroups.map(g => g.group), ...this.slotGroup.children];
    const hits = ray.intersectObjects(targets, true);
    for (const h of hits) {
      if (h.object.isInstancedMesh && h.instanceId != null) {
        const idx = h.instanceId;
        const meshPage = h.object.userData.page;
        const member = this.members.find((m, i) => Math.floor(i / 256) === meshPage && i % 256 === idx);
        if (member && this.onFace) { this.onFace(member); return; }
      }
      let o = h.object, spot = null, empty = false;
      while (o) {
        if (o.userData?.spot) spot = o.userData.spot;
        if (o.userData?.empty) empty = true;
        o = o.parent;
      }
      if (spot) {
        const present = this.presentGroups.find(g => g.spot === spot);
        if (present && this.onPresent) { this.onPresent(present); return; }
      }
      if (empty && this.onEmpty) { this.onEmpty(); return; }
    }
  }

  // ---------------------------------------------------------------- frame

  resize() {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const aspect = w / h;
    this.camera.aspect = aspect;
    const boxH = 9.35, boxW = 6.35;
    let pad = 1.34, shiftX = 0, lookY = 5.7;
    if (aspect > 1.55) { pad = 1.64; shiftX = -2.7; lookY = 5.15; }
    else if (aspect > 1.15) { pad = 1.5; shiftX = -1.2; lookY = 5.45; }
    const visH = Math.max(boxH, boxW / aspect) * pad;
    const dist = (visH / 2) / Math.tan((this.camera.fov / 2) * Math.PI / 180);
    this.camera.position.set(shiftX, 6.9, dist);
    this.camera.lookAt(shiftX, lookY, 0);
    this.camera.updateProjectionMatrix();
    this.dist = dist;
  }

  update(dt) {
    const t = (this.time += dt);
    let spin = this.spin;
    if (!this.dragging) {
      // friction, and a slow idle sway once it's calm
      this.spin *= Math.exp(-1.22 * dt);
      if (Math.abs(this.spin) < 0.08) this.spin = 0;
      if (Math.abs(this.spin) < 1.2) {
        this.rot += Math.sin(t * 0.5) * 0.00075 + Math.sin(t * 0.23 + 1) * 0.0004;
      }
    }
    spin = this.spin;
    this.rot += this.spin * dt;
    this.treeGroup.rotation.y = this.rot;
    this.treeGroup.rotation.x = this.dragging ? this.dragTilt * 0.35 : 0;

    if (Math.abs(spin) > 2.2) this.calm = 0;
    else this.calm += dt;

    const dW = (spin - (this.prevSpin ?? spin)) / Math.max(dt, 0.001);
    this.prevSpin = spin;

    const ctx = {
      rot: this.rot, spin, dW, time: t, calm: this.calm,
      colliders: this.colliders,
      onPuff: (x, y, z, k) => this.puff(x, y, z, k),
    };

    const pos = new THREE.Vector3();
    const q = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);

    for (const mesh of this.meshes) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.geometry.attributes.aMeta.needsUpdate = true;
    }
    for (const mesh of this.meshes) mesh.count = 0;

    // faces
    let i = 0;
    for (const m of this.members) {
      const o = this.ornaments.get(m.key);
      if (!o) { i++; continue; }
      o.update(dt, ctx);
      o.world(this.rot, pos);
      const size = o.size;
      scl.set(size, size, 1);
      const page = Math.floor(i / 256), cell = i % 256;
      const mesh = this.meshes[page];
      if (mesh) {
        mesh.count = Math.max(mesh.count, cell + 1);
        this._m = this._m || new THREE.Matrix4();
        this._m.compose(pos, o.quat, scl);
        mesh.setMatrixAt(cell, this._m);
        const col = cell % 16, row = Math.floor(cell / 16);
        mesh.geometry.attributes.aMeta.setXYZ(cell, col / 16, 1 - (row + 1) / 16, o.top ? 1 : 0);
      }
      i++;
    }

    // empty top slots gently pulse and always face the viewer
    for (const s of this.slotGroup.children) {
      const k = 1 + Math.sin(t * 2.2) * 0.035;
      s.scale.setScalar(k);
      const c = Math.cos(this.rot), sn = Math.sin(this.rot);
      const wx = s.position.x * c + s.position.z * sn;
      const wz = -s.position.x * sn + s.position.z * c;
      s.rotation.y = Math.atan2(this.camera.position.x - wx, this.camera.position.z - wz) - this.rot;
    }

    // snow
    const p = this.snow.geometry.attributes.position;
    for (let j = 0; j < p.count; j++) {
      let y = p.getY(j) - (0.24 + this.flakeSeed[j] * 0.5) * dt;
      if (y < 0) y = 11 + Math.random() * 2;
      p.setY(j, y);
      p.setX(j, p.getX(j) + Math.sin(t * 0.5 + j) * 0.006 * dt);
    }
    p.needsUpdate = true;

    // topper glow breathe
    if (this.topper) {
      const s = 2.7 + Math.sin(t * 1.6) * 0.16;
      const sprite = this.topper.children[0];
      if (sprite) sprite.scale.setScalar(s);
      this.topper.rotation.y = -this.rot * 0.2;
    }
  }

  puff(x, y, z, k) {
    if (this.reduced) return;
    if (!this.puffs) {
      this.puffs = [];
      this.puffGeo = new THREE.BufferGeometry();
      this.puffMat = new THREE.PointsMaterial({
        map: flakeTexture(), size: 0.16, transparent: true, depthWrite: false,
        opacity: 0.9, color: '#ffffff', sizeAttenuation: true,
      });
    }
    if (this.puffs.length > 70) return;
    this.puffs.push({ x, y, z, vx: (Math.random() - 0.5) * 1.6, vy: 0.4 + Math.random() * 1.3, vz: (Math.random() - 0.5) * 1.6, life: 0.5 });
    this.syncPuffs();
  }

  syncPuffs() {
    if (!this.puffPoints) {
      this.puffPoints = new THREE.Points(this.puffGeo, this.puffMat);
      this.puffPoints.frustumCulled = false;
      this.scene.add(this.puffPoints);
    }
    const n = this.puffs.length;
    const a = new Float32Array(n * 3);
    this.puffs.forEach((p, i) => { a[i * 3] = p.x; a[i * 3 + 1] = p.y; a[i * 3 + 2] = p.z; });
    this.puffGeo.setAttribute('position', new THREE.BufferAttribute(a, 3));
    this.puffGeo.attributes.position.needsUpdate = true;
    this.puffGeo.setDrawRange(0, n);
  }

  updatePuffs(dt) {
    if (!this.puffs?.length) return;
    for (const p of this.puffs) {
      p.life -= dt;
      p.vy -= 1.6 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    this.puffs = this.puffs.filter(p => p.life > 0);
    this.syncPuffs();
  }

  loop(now) {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, (now - (this.last || now)) / 1000) || 0.016;
    this.last = now;
    this.update(dt);
    this.updatePuffs(dt);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    document.removeEventListener('visibilitychange', this.visHandler);
    this.renderer.dispose();
  }
}
