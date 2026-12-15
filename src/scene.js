import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { SKIES, TREES, LIGHTS, DEFAULT_LOOK, MAX_TOP, tiersFor } from '../looks.js';
import { FaceAtlas } from './faces.js';
import { Ornament } from './ornament.js';
import { buildTier, makeTopper, makeLights, glowTexture, flakeTexture, tagTexture, matcapTexture, snowMatcapTexture } from './geo.js';

const H = 8.75;          // top of the canopy
const BASE_Y = 0.42;
const MAX_R = 2.55;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const radiusAt = y => {
  const t = clamp((y - BASE_Y) / (H - BASE_Y), 0, 1);
  return MAX_R * Math.pow(1 - t, 0.9) + 0.24;
};

// widest a bough can reach at height y: skirt radius plus its lobes
const ENVELOPE = 1.2;
const envelopeAt = y => radiusAt(y) * ENVELOPE + 0.06;

// crown of gold faces: sits on the tree's shoulder, not floating beside the
// tip. slots are spaced evenly in screen-x, not by angle, so perspective
// doesn't squeeze the ends together.
const CROWN_Y = H - 2.8;
const CROWN_HALF = 1.4;
const CROWN_R = 2.0;
const CROWN_CHORD = (2 * CROWN_HALF) / (MAX_TOP - 1);
// rank (1..5, the owner's order) → slot index: first goes centre, then outward
const CROWN_RANK = [2, 1, 3, 0, 4];

// faces are drawn on a quad a little bigger than the face disc so the shader
// can paint a dark backing ring behind it
const FACE_GEO = 1.45;
const FACE_RING = 1.24;                  // backing ring ends at this multiple of the face radius
const FACE_FIT = FACE_RING / (0.985 * FACE_GEO);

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
    // d = 1.0 is the edge of the face disc, 1.24 the outer edge of the backing
    // ring — which is exactly the mid-point of the quad, so nothing gets clipped
    float d = length(uv - 0.5) * 2.0 * 1.24;
    float top = vCell.z;
    if (d > 1.24) discard;
    vec3 ldir = normalize(vec3(-0.35, 0.55, 0.75));
    float lit = max(0.0, dot(normalize(vN), ldir));
    float ramp = smoothstep(0.0, 0.35, lit);
    if (d > 0.985) {
      // dark green (bronze for the top row) backing so the face reads as a token,
      // with a crescent shadow where the disc presses it on the light side
      vec3 a = mix(vec3(0.035, 0.11, 0.08), vec3(0.33, 0.22, 0.04), top);
      vec3 b = mix(vec3(0.09, 0.24, 0.17), vec3(0.62, 0.44, 0.12), top);
      vec2 dir = normalize(uv - 0.5 + vec2(0.0001));
      float arc = smoothstep(0.1, 0.9, dot(dir, normalize(vec2(0.7, -0.7))));
      float crescent = 0.55 + 0.45 * (1.0 - arc * smoothstep(1.24, 0.99, d));
      float edge = 1.0 - smoothstep(1.14, 1.24, d);
      gl_FragColor = vec4(mix(a, b, lit) * crescent, edge * 0.95);
      return;
    }
    // map the face disc back onto the whole atlas cell
    vec2 cellUv = 0.5 + (uv - 0.5) * (1.24 / 0.985);
    vec4 tex = texture2D(map, vCell.xy + (cellUv * 0.995 + 0.0025) * 0.0625);
    vec3 col = tex.rgb;
    // domed bauble falloff: centre bright, edge shaded, plus a rolling glint
    float dome = sqrt(max(0.0, 1.0 - pow(min(d, 1.0), 2.0)));
    col *= (0.66 + 0.42 * ramp) * (0.82 + 0.28 * dome);
    float glint = exp(-pow(length(uv - vec2(0.30, 0.70)) * 3.2, 2.0)) * 0.32 * ramp;
    col += vec3(glint);
    // fresnel edge so faces don't die flat when the tree turns them side-on
    float fres = pow(1.0 - abs(normalize(vN).z), 2.0);
    vec3 fresCol = mix(vec3(0.45, 0.55, 0.8), vec3(1.0, 0.78, 0.22), top);
    col += fresCol * fres * 0.28;
    // narrow rim, shaded with the face instead of pasted on
    vec3 rim = mix(vec3(0.99, 0.98, 0.99), vec3(1.0, 0.78, 0.22), top);
    rim *= 0.55 + 0.45 * lit;
    float ring = smoothstep(0.90, 0.935, d) * (1.0 - smoothstep(0.955, 0.985, d));
    col = mix(col, rim, ring * 0.85);
    if (top > 0.5) col += rim * smoothstep(0.86, 0.98, d) * 0.22;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function makeFaceMaterial(page) {
  return new THREE.ShaderMaterial({
    uniforms: { map: { value: page.texture } },
    vertexShader: VERT,
    fragmentShader: FRAGMENT,
    side: THREE.DoubleSide,
    transparent: true,
  });
}

// ------------------------------------------------------------------ presents

function presentMesh(color, size, logo) {
  const g = new THREE.Group();
  const mc = matcapTexture();
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(size, size * 0.86, size * 0.86),
    new THREE.MeshMatcapMaterial({ color, matcap: mc }),
  );
  box.position.y = size * 0.43;
  g.add(box);
  const lid = new THREE.Mesh(
    new THREE.BoxGeometry(size * 1.06, size * 0.16, size * 0.94),
    new THREE.MeshMatcapMaterial({ color, matcap: mc }),
  );
  lid.position.y = size * 0.86;
  g.add(lid);
  const ribbon = new THREE.MeshMatcapMaterial({ color: '#fff4e0', matcap: mc });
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
    this.settling = false;
    this.settled = false;
    this.settleTarget = null;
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
    // no lights, no tone mapping: every surface uses the same matcap family,
    // so colours land exactly as authored and shading is one texture fetch
    this.renderer.toneMapping = THREE.NoToneMapping;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffffff, 45, 95);
    this.camera = new THREE.PerspectiveCamera(27, 1, 0.1, 220);
    this.ignite = 0.8;
    this.squashT = 1;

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
      new THREE.PlaneGeometry(420, 160),
      new THREE.MeshBasicMaterial({ map: skyTex, depthWrite: false, depthTest: false, fog: false }),
    );
    skyPlane.position.set(0, -30, -70);
    skyPlane.renderOrder = -100;
    this.skyPlane = skyPlane;
    this.scene.add(skyPlane);

    // warm glow sitting low behind the tree, aligned with the old key light
    const sun = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTexture(), color: '#ffcf9b', transparent: true, blending: THREE.AdditiveBlending,
      depthWrite: false, opacity: 0.22, fog: false,
    }));
    sun.scale.set(9, 9, 1);
    sun.position.set(-16, 7, -38);
    this.sunGlow = sun;
    this.scene.add(sun);

    const fade = (() => {
      const c = document.createElement('canvas');
      c.width = c.height = 256;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(128, 128, 12, 128, 128, 128);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.6, 'rgba(255,255,255,1)');
      g.addColorStop(0.85, 'rgba(255,255,255,.5)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, 256, 256);
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })();
    this.groundFade = fade;
    const snow = new THREE.Mesh(
      new THREE.CircleGeometry(58, 56),
      new THREE.MeshBasicMaterial({
        color: '#ffffff', map: fade, transparent: true, depthWrite: false,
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
    this.shadowTex = shadowTex;
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0.9, 0.005, -0.6);
    shadow.scale.set(1.15, 0.8, 1);
    this.scene.add(shadow);

    // soft blob shadows under landed faces — one instanced mesh, height-gated
    // in update() so a face only grounds itself as it reaches the snow
    {
      const sg = new THREE.CircleGeometry(0.5, 18);
      sg.rotateX(-Math.PI / 2);
      this.faceShadows = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({
        map: shadowTex, transparent: true, depthWrite: false,
      }), 300);
      this.faceShadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.faceShadows.frustumCulled = false;
      this.faceShadows.renderOrder = 1;
      this.scene.add(this.faceShadows);
    }

    // the snow bank and drifts as one merged mesh — one draw instead of seventeen
    {
      const parts = [];
      const put = (px, py, pz, sx, sy, sz, ry) => {
        const g = new THREE.SphereGeometry(1, 14, 9);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(px, py, pz),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry || 0),
          new THREE.Vector3(sx, sy, sz),
        );
        g.applyMatrix4(m);
        parts.push(g);
      };
      put(0, 0.02, 2.7, 3.0, 0.5, 1.3, 0);
      const merged = mergeGeometries(parts, false);
      for (const q of parts) q.dispose();
      this.driftMat = new THREE.MeshMatcapMaterial({ color: '#ffffff', matcap: snowMatcapTexture() });
      const drifts = new THREE.Mesh(merged, this.driftMat);
      this.scene.add(drifts);
    }
  }

  buildTrunk() {
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.26, 0.34, 0.9, 12),
      new THREE.MeshMatcapMaterial({ color: '#8a5a34', matcap: matcapTexture() }),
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
      map: flakeTexture(), size: 0.19, transparent: true, depthWrite: false,
      opacity: 0.82, sizeAttenuation: true,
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
    // taller than the step so each skirt tucks under the one above it
    const tierH = step * 1.42;
    for (let k = 0; k < tiers; k++) {
      const yBot = BASE_Y + k * step;
      const yTop = Math.min(H, yBot + tierH);
      const rBot = radiusAt(yBot + 0.08) * 1.04;
      const rTop = Math.max(0.14, radiusAt(yTop) * 0.58);
      const { geo, snow } = buildTier({ rBot, rTop, yBot, yTop, palette: tree, tier: k, seed });
      const mat = new THREE.MeshMatcapMaterial({
        matcap: matcapTexture(), vertexColors: true,
      });
      const mesh = new THREE.Mesh(geo, mat);
      this.tierGroup.add(mesh);
      if (snow) {
        const sm = new THREE.Mesh(snow, new THREE.MeshMatcapMaterial({ color: '#ffffff', matcap: matcapTexture(), vertexColors: true }));
        this.tierGroup.add(sm);
      }
      this.tierData.push({ yTop, yBot, rTop, rBot, baseR: rBot });
    }

    // close the top of the tree with a proper little peak
    const tipGeo = new THREE.ConeGeometry(0.24, 0.66, 18, 1, false);
    tipGeo.translate(0, H + 0.22, 0);
    const tipMesh = new THREE.Mesh(tipGeo, new THREE.MeshMatcapMaterial({
      color: tree[2], matcap: matcapTexture(),
    }));
    this.tierGroup.add(tipMesh);

    // milestone ignition: lights and star halo brighten at the existing
    // 5 / 30 / 150 tiers — nothing is hidden, the tree just wakes up
    this.ignite = count < 5 ? 0.15 : count < 30 ? 0.5 : count < 150 ? 0.8 : 1;
    const lights = makeLights(this.tierData, this.look.lights, H, this.ignite);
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
    this.ground.material.color.set(sky.snow);
    if (this.driftMat) this.driftMat.color.set(sky.snow);
    if (this.scene.fog) this.scene.fog.color.set(sky.low);
    if (this.skyCanvas && this.skyPlane) {
      const x = this.skyCanvas.getContext('2d');
      const hC = this.skyCanvas.height;
      const g = x.createLinearGradient(0, 0, 0, hC);
      // the plane runs from y = +50 down to y = -110; with the raised diorama
      // camera the visible sky sits between roughly y = 3 and y = 34, so the
      // gradient is spread across the top half of the canvas
      g.addColorStop(0, sky.top);
      g.addColorStop(0.35, sky.top);
      g.addColorStop(0.55, sky.mid);
      g.addColorStop(0.72, sky.low);
      g.addColorStop(1, sky.low);
      x.fillStyle = g;
      x.fillRect(0, 0, this.skyCanvas.width, hC);
      this.skyPlane.material.map.needsUpdate = true;
    }
    if (this.sunGlow) {
      this.sunGlow.material.color.set(sky.sun);
      this.sunGlow.material.opacity = sky.stars ? 0.26 : 0.16;
    }
  }

  buildPresents() {
    for (const p of this.presentGroups) this.scene.remove(p.group);
    this.presentGroups = [];
    this.colliders = [];
    const spots = [
      { spot: 1, x: 0, z: 2.92, size: 0.96 },
      { spot: 2, x: -1.98, z: 2.68, size: 0.68 },
      { spot: 3, x: 1.98, z: 2.68, size: 0.68 },
    ];
    const colours = ['#ef5d6c', '#3f8fdc', '#7ac47f'];
    for (const s of spots) {
      const sponsor = this.sponsors.find(x => x.spot === s.spot);
      const color = sponsor?.colour || colours[s.spot - 1];
      const group = new THREE.Group();
      // tinted contact shadow so the present sits in the snow instead of floating
      if (this.shadowTex) {
        this._blobGeo = this._blobGeo || new THREE.CircleGeometry(0.5, 20).rotateX(-Math.PI / 2);
        this._blobMat = this._blobMat || new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false });
        const blob = new THREE.Mesh(this._blobGeo, this._blobMat);
        blob.scale.setScalar(s.size * 2.6);
        blob.position.set(0.16, -0.26, -0.12);
        blob.renderOrder = 1;
        group.add(blob);
      }
      const logo = this.logoTexture(sponsor);
      const box = presentMesh(color, s.size, logo);
      group.add(box);
      if (!sponsor) {
        const tag = emptyTag();
        tag.scale.setScalar(s.size * 0.78);
        tag.position.set(0, s.size * 0.47, s.size * 0.455);
        group.add(tag);
      }
      group.position.set(s.x, 0.38, s.z);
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
    if (this.members.length > prev.length && prev.length > 0) this.squashT = 0;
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

  baseSize() {
    const n = Math.max(1, this.members.length);
    const base = 0.5 + 1.95 / Math.sqrt(n + 6);
    // past 100 faces there is no room left at this size — shrink a touch more
    // so the discs still clear each other on the busiest trees
    if (n > 100) return Math.max(0.34, base - (n - 100) * 0.00072);
    return base;
  }

  // size of a gold top-row face when k of them are on the crown. the chord
  // between slots caps it so neighbours never overlap, however many there are.
  topSizeFor(k) {
    const base = this.baseSize();
    k = clamp(k, 1, MAX_TOP);
    if (k === 1) return Math.min(base * 1.08, CROWN_CHORD * 1.35);
    return Math.min(base * (1.52 - 0.11 * k), CROWN_CHORD / 1.38);
  }

  sizeFor(m) {
    if (!m.top) return this.baseSize();
    return this.topSizeFor(this.members.filter(x => x.top).length || 1);
  }

  // ornaments hang clear of the boughs: bough envelope + face radius + backing ring
  rFor(y, size) {
    return envelopeAt(y) + 0.64 * size + 0.05;
  }

  layout() {
    const body = this.members.filter(m => !m.top);
    const base = this.baseSize();
    const rFor = y => this.rFor(y, base);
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
      const shortTree = body.length <= 8;
      const yLo = shortTree ? 1.85 : 1.45;
      const yHi = shortTree ? H - 3.75 : H - 3.55;
      const spanY = yHi - yLo;
      // rows are spaced one face apart vertically when there's room; when the
      // tree is crowded they pack tighter (and stagger) so the rings stay round
      const pitch = 1.05 * base;
      const perRing = Math.max(4, Math.floor((Math.PI * 2 * ((rFor(yLo) + rFor(yHi)) / 2)) / pitch));
      const rows = shortTree ? 2 : clamp(Math.max(Math.round(spanY / pitch), Math.ceil(body.length / perRing)), 2, 16);

      // distribute the body over rings, wider rings get more faces
      const heights = [], weights = [];
      for (let i = 0; i < rows; i++) {
        const y = rows === 1 ? (yLo + yHi) / 2 : yLo + (i / (rows - 1)) * spanY;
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
        // every ring is centred on the front (angle 0) so the resting tree faces you
        const span = cnt <= 3 ? Math.min(1.5, 0.62 * cnt) : cnt <= 5 ? Math.min(2.4, 0.52 * cnt) : Math.PI * 2;
        const full = span >= 6.2;
        // odd rows shift by half a face, so rows nest instead of stacking on top of each other
        const stepA = span / Math.max(1, cnt);
        const baseA = (full ? -Math.PI : -span / 2) + (r % 2 ? stepA * 0.5 : 0);
        for (let i = 0; i < cnt && idx < body.length; i++, idx++) {
          const a = baseA + ((i + 0.5) / Math.max(1, cnt)) * span;
          placed.set(body[idx].key, { x: Math.sin(a) * r0, y, z: Math.cos(a) * r0, angle: a });
        }
      }
    }

    // the owner's row: a fixed, shallow gold crown on the front shoulder. slots
    // never move; a face's rank (owner's order, 1..5) picks its slot once, so
    // adding another top face never shuffles the ones already there.
    const tops = this.members.filter(m => m.top).slice(0, MAX_TOP);
    const ids = this.members.map(m => m.key);
    const topSlots = [];
    for (let i = 0; i < MAX_TOP; i++) {
      const u = MAX_TOP === 1 ? 0 : (i / (MAX_TOP - 1) - 0.5) * 2;
      const x = u * CROWN_HALF;
      const z = Math.sqrt(Math.max(0.1, CROWN_R * CROWN_R - x * x));
      topSlots.push({
        x,
        y: CROWN_Y + 0.1 - 0.24 * u * u,
        z,
        angle: Math.atan2(x, z),
      });
    }
    this.topSlotsData = topSlots;
    const used = new Set();
    const ranked = [...tops].sort((a, b) => (a.top || 99) - (b.top || 99));
    for (const m of ranked) {
      const rank = Number(m.top);
      let slot = rank >= 1 && rank <= MAX_TOP ? CROWN_RANK[rank - 1] : undefined;
      if (slot == null || used.has(slot)) slot = CROWN_RANK.find(i => !used.has(i));
      if (slot == null) continue;
      used.add(slot);
      placed.set(m.key, topSlots[slot]);
    }
    this.crownTaken = used;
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
      c.traverse?.(o => { o.geometry?.dispose?.(); o.material?.dispose?.(); });
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }
    if (!this.showEmpty) return;
    const slots = this.topSlotsData || [];
    // rings are always drawn at the size a face would be if all five slots filled,
    // so they never overlap each other or resize as tops are added
    const ringR = 0.43 * this.topSizeFor(MAX_TOP);
    const tube = Math.max(0.024, ringR * 0.085);
    const taken = this.crownTaken || new Set();
    for (let i = 0; i < MAX_TOP; i++) {
      if (taken.has(i)) continue;
      const s = slots[i];
      if (!s) continue;
      const g = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(ringR, tube, 8, 36),
        new THREE.MeshMatcapMaterial({ color: '#ffd24d', matcap: matcapTexture() }),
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
      const geo = new THREE.PlaneGeometry(FACE_GEO, FACE_GEO);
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

  // one framing for live page, stills and video: high-angle telephoto diorama,
  // lifted clear of the phone dock
  frameCamera(w, h) {
    const aspect = w / h;
    this.camera.aspect = aspect;
    const boxH = 9.35, boxW = 6.35;
    let pad = 1.26, shiftX = 0, lookY = 4.1;
    if (aspect > 1.55) { pad = 1.4; shiftX = -1.4; lookY = 4.55; }
    else if (aspect > 1.15) { pad = 1.34; shiftX = -0.7; lookY = 4.35; }
    const visH = Math.max(boxH, boxW / aspect) * pad;
    const dist = (visH / 2) / Math.tan((this.camera.fov / 2) * Math.PI / 180);
    this.camera.position.set(shiftX, lookY + dist * 0.35, dist);
    this.camera.lookAt(shiftX, lookY, 0);
    this.camera.updateProjectionMatrix();
    this.dist = dist;
    if (this.scene.fog) {
      this.scene.fog.near = dist * 1.35;
      this.scene.fog.far = dist * 2.6;
    }
  }

  // Render one frame at an exact size (for sharing) without touching the page.
  renderAt(width, height) {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.frameCamera(width, height);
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
        // ignore the empty corners of the quad: only the disc and its ring count
        if (h.uv && Math.hypot(h.uv.x - 0.5, h.uv.y - 0.5) * 2 * FACE_RING > 1.26) continue;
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
    // busy trees step down a pixel tier — DOM text stays native-res regardless
    const dprCap = this.members.length > 100 ? 1.5 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.frameCamera(w, h);
  }

  update(dt) {
    const t = (this.time += dt);
    const TWO = Math.PI * 2;
    if (!this.dragging) {
      // friction
      this.spin *= Math.exp(-1.22 * dt);
      if (Math.abs(this.spin) < 0.08) this.spin = 0;
    }
    if (this.dragging) {
      this.settling = false;
      this.settled = false;
      this.settleTarget = null;
      this.rot += this.spin * dt;
    } else if (this.settling) {
      if (Math.abs(this.spin) >= 0.9) {
        // kicked again mid-settle: go back to plain spinning
        this.settling = false;
        this.settleTarget = null;
        this.rot += this.spin * dt;
      } else {
        // ease round to the nearest front-facing turn so the crown and front
        // rings always come back to the camera
        const diff = this.settleTarget - this.rot;
        this.rot += diff * (1 - Math.exp(-4 * dt));
        if (Math.abs(diff) < 0.002) { this.rot = this.settleTarget; this.settling = false; this.settled = true; }
      }
    } else if (this.settled) {
      if (Math.abs(this.spin) >= 0.3) {
        this.settled = false;
        this.rot += this.spin * dt;
      } else {
        // slow idle sway around the settled front
        this.rot += (Math.sin(t * 0.5) * 0.045 + Math.sin(t * 0.23 + 1) * 0.024) * dt;
      }
    } else if (Math.abs(this.spin) < 0.25) {
      // the spin has died out — start settling on the nearest full turn
      this.settleTarget = Math.round(this.rot / TWO) * TWO;
      this.settling = true;
      const diff = this.settleTarget - this.rot;
      this.rot += diff * (1 - Math.exp(-4 * dt));
      if (Math.abs(diff) < 0.002) { this.rot = this.settleTarget; this.settling = false; this.settled = true; }
    } else {
      this.rot += this.spin * dt;
    }
    const spin = this.spin;
    this.treeGroup.rotation.y = this.rot;
    this.treeGroup.rotation.x = this.dragging ? this.dragTilt * 0.35 : 0;
    // a little squash-and-stretch when someone lands on the tree
    if (this.squashT < 1) {
      this.squashT = Math.min(1, this.squashT + dt / 0.55);
      const sq = Math.sin(Math.PI * this.squashT);
      this.treeGroup.scale.set(1 + 0.028 * sq, 1 - 0.045 * sq, 1 + 0.028 * sq);
    } else if (this.treeGroup.scale.y !== 1) {
      this.treeGroup.scale.set(1, 1, 1);
    }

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
      const size = o.size * FACE_FIT;   // quad is bigger than the face disc; keep the face at `size`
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
      // blob shadow on the snow once a face is down or nearly down
      if (this.faceShadows && i < 300) {
        this._m = this._m || new THREE.Matrix4();
        if (o.state === 'grounded' || (o.state === 'flying' && pos.y < 1.3)) {
          const fade = o.state === 'grounded' ? 1 : Math.max(0.25, 1 - pos.y / 1.6);
          const bs = o.size * 2.3 * fade;
          this._sp = this._sp || new THREE.Vector3();
          this._sp.set(pos.x + 0.18, 0.035, pos.z - 0.12);
          this._ss = this._ss || new THREE.Vector3();
          this._ss.set(bs, bs, bs);
          this._qi = this._qi || new THREE.Quaternion();
          this._m.compose(this._sp, this._qi, this._ss);
        } else {
          this._m.makeScale(0, 0, 0);
        }
        this.faceShadows.setMatrixAt(i, this._m);
      }
      i++;
    }
    if (this.faceShadows) this.faceShadows.instanceMatrix.needsUpdate = true;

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
      let y = p.getY(j) - (0.15 + this.flakeSeed[j] * 0.34) * dt;
      if (y < 0) y = 11 + Math.random() * 2;
      p.setY(j, y);
      p.setX(j, p.getX(j) + Math.sin(t * 0.5 + j) * 0.006 * dt);
    }
    p.needsUpdate = true;

    // topper glow breathe, brighter as the tree ignites at its milestones
    if (this.topper) {
      const s = (2.7 + Math.sin(t * 1.6) * 0.16) * (0.5 + 0.75 * (this.ignite ?? 0.8));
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
