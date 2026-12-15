import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LIGHTS } from '../looks.js';
import { seeded } from './demo.js';

let _glow = null, _flake = null, _matcap = null, _snowcap = null;

// brighter matcap for snow surfaces so banks/drifts stay snow-white, not grey
export function snowMatcapTexture() {
  if (_snowcap) return _snowcap;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#eef1f6';
  x.fillRect(0, 0, 256, 256);
  let g = x.createRadialGradient(88, 72, 8, 88, 72, 150);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,.4)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  g = x.createRadialGradient(196, 208, 20, 196, 208, 190);
  g.addColorStop(0, 'rgba(110,130,175,.38)');
  g.addColorStop(1, 'rgba(110,130,175,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  _snowcap = new THREE.CanvasTexture(c);
  _snowcap.colorSpace = THREE.SRGBColorSpace;
  return _snowcap;
}

// one painted sphere texture that *is* the lighting — every standard material
// gets replaced by matcap so the whole scene shares one pre-lit family
export function matcapTexture() {
  if (_matcap) return _matcap;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#b9beb4';
  x.fillRect(0, 0, 256, 256);
  // warm key light, top-left
  let g = x.createRadialGradient(88, 72, 8, 88, 72, 150);
  g.addColorStop(0, 'rgba(255,252,240,1)');
  g.addColorStop(0.45, 'rgba(255,246,222,.55)');
  g.addColorStop(1, 'rgba(255,246,222,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  // soft shadow toward bottom-right, faintly cool
  g = x.createRadialGradient(196, 208, 20, 196, 208, 190);
  g.addColorStop(0, 'rgba(24,34,52,.62)');
  g.addColorStop(1, 'rgba(24,34,52,0)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  // warm snow bounce along the bottom edge
  g = x.createLinearGradient(0, 150, 0, 256);
  g.addColorStop(0, 'rgba(255,196,150,0)');
  g.addColorStop(1, 'rgba(255,196,150,.30)');
  x.fillStyle = g; x.fillRect(0, 0, 256, 256);
  _matcap = new THREE.CanvasTexture(c);
  _matcap.colorSpace = THREE.SRGBColorSpace;
  return _matcap;
}

export function glowTexture() {
  if (_glow) return _glow;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,.9)');
  g.addColorStop(0.45, 'rgba(255,255,255,.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  _glow = new THREE.CanvasTexture(c);
  _glow.colorSpace = THREE.SRGBColorSpace;
  return _glow;
}

export function flakeTexture() {
  if (_flake) return _flake;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,.95)');
  g.addColorStop(0.4, 'rgba(255,255,255,.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  _flake = new THREE.CanvasTexture(c);
  _flake.colorSpace = THREE.SRGBColorSpace;
  return _flake;
}

function paint(geo, top, bottom, lo = 0, hi = 1) {
  const p = geo.attributes.position;
  const colors = new Float32Array(p.count * 3);
  const a = new THREE.Color(bottom);
  const b = new THREE.Color(top);
  for (let i = 0; i < p.count; i++) {
    const t = Math.min(1, Math.max(0, (p.getY(i) - lo) / Math.max(0.001, hi - lo)));
    const c = a.clone().lerp(b, t);
    // the underside of each bough sits in its own shadow
    if (t < 0.2) c.multiplyScalar(0.68 + 0.32 * (t / 0.2));
    const ang = Math.atan2(p.getX(i), p.getZ(i));
    c.multiplyScalar(0.95 + 0.05 * Math.sin(ang * 3.0 + t * 4));
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function paintFlat(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

// One layer of the tree: an overlapping skirt of branches with a scalloped
// rim, plus a dark inner cone so you can't see through the gaps. The skirts
// are what make it read as a fir instead of a stack of rings.
export function buildTier({ rBot, rTop, yBot, yTop, palette, tier, seed }) {
  const rand = seeded(seed + tier * 131);
  const h = Math.max(0.4, yTop - yBot);
  const SEG = 72, ROWS = 8;
  const lobes = Math.max(5, Math.round(3 + rBot * 2.1));
  const ph = rand() * Math.PI * 2;
  const ph2 = rand() * Math.PI * 2;

  const cBot = new THREE.Color(palette[2]);
  const cMid = new THREE.Color(palette[1]);
  const cTop = new THREE.Color(palette[0]);
  const cTip = new THREE.Color(palette[3]);

  const cols = SEG + 1, rows = ROWS + 1;
  const pos = new Float32Array(cols * rows * 3);
  const col = new Float32Array(cols * rows * 3);
  const idx = [];
  const c = new THREE.Color();

  for (let j = 0; j < rows; j++) {
    const v = j / ROWS;
    const amp = Math.pow(1 - v, 1.25);
    const rLin = rTop + (rBot - rTop) * Math.pow(1 - v, 1.12);
    for (let i = 0; i < cols; i++) {
      const th = (i / SEG) * Math.PI * 2;
      const w = Math.sin(lobes * th + ph);
      const w2 = Math.sin(2 * lobes * th + ph2);
      const rr = rLin * (1 + amp * (0.1 * w + 0.042 * w2));
      const yy = yBot + v * h - amp * (0.08 * w + 0.028 * w2 + 0.03);
      const k = j * cols + i;
      pos[k * 3] = Math.sin(th) * rr;
      pos[k * 3 + 1] = yy;
      pos[k * 3 + 2] = Math.cos(th) * rr;

      if (v < 0.45) c.copy(cBot).lerp(cMid, v / 0.45);
      else c.copy(cMid).lerp(cTop, (v - 0.45) / 0.55);
      // lobe crests catch light, valleys fall deep into shade — asymmetric so
      // the tiers read as clumps of boughs, not a sine-wave lampshade
      const lobe = w > 0 ? 1 + 0.10 * amp * w : 1 + 0.45 * amp * w;
      c.multiplyScalar(Math.max(0.3, lobe + 0.12 * amp * w2));
      // the skirt above shadows this one: a dark band along the underside…
      if (v < 0.35) c.multiplyScalar(0.48 + 0.52 * (v / 0.35));
      // …but the snow underneath bounces warm light back onto the bottom rim
      if (v < 0.15) c.lerp(new THREE.Color('#ffe9d2'), 0.28 * (1 - v / 0.15));
      // a little frost on the tips of the lobes
      if (v < 0.14 && w > 0.7) c.lerp(cTip, 0.36 * (1 - v / 0.14) * (w - 0.7) / 0.3);
      col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
    }
  }
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < SEG; i++) {
      const a = j * cols + i, b = a + 1, d = a + cols, e = d + 1;
      idx.push(a, b, d, b, e, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  // inner body: closed enough that no sky shows through the overlaps.
  // kept much darker than the skirt so gaps read as depth, not more tree
  const core = new THREE.CylinderGeometry(Math.max(0.12, rTop * 0.92), rBot * 0.8, h, 28, 1, true);
  core.translate(0, (yBot + yTop) / 2, 0);
  core.deleteAttribute('uv');
  paint(core, palette[1], palette[0], yBot, yTop);
  {
    const ca = core.attributes.color;
    for (let i = 0; i < ca.count; i++) { ca.setXYZ(i, ca.getX(i) * 0.5, ca.getY(i) * 0.5, ca.getZ(i) * 0.5); }
  }

  const snowGeo = snowClumps();
  const finish = g => {
    if (!snowGeo) return { geo: g, snow: null };
    const all = mergeGeometries([g, snowGeo], false);
    g.dispose(); snowGeo.dispose();
    return { geo: all, snow: null };
  };

  if (tier === 0) {
    // flat-ish underside so the tree sits on the snow instead of hovering
    const under = new THREE.CircleGeometry(rBot * 0.82, 28);
    under.rotateX(Math.PI / 2);
    under.translate(0, yBot, 0);
    under.deleteAttribute('uv');
    paintFlat(under, palette[0]);
    const both = mergeGeometries([geo, core, under], false);
    geo.dispose(); core.dispose(); under.dispose();
    return finish(both);
  }
  const merged = mergeGeometries([geo, core], false);
  geo.dispose(); core.dispose();
  return finish(merged);

  // little snow clumps sitting on the rim of the strongest lobes, merged into
  // the tier itself — same material, no extra draw call
  function snowClumps() {
    const parts = [];
    for (let j = 0; j < lobes; j++) {
      if (rand() > 0.55) continue;
      const th = (Math.PI / 2 - ph + Math.PI * 2 * j) / lobes;
      const cap = new THREE.SphereGeometry(1, 7, 4);
      const arc = (Math.PI * 2 * rBot) / lobes;
      cap.scale(Math.max(0.14, arc * 0.3), 0.055 + rand() * 0.035, 0.2 + rand() * 0.07);
      cap.translate(0, 0, rBot * 1.03);
      cap.rotateY(th);
      cap.translate(0, yBot + 0.02, 0);
      cap.deleteAttribute('uv');
      paintFlat(cap, '#fdfdff');
      parts.push(cap);
    }
    if (!parts.length) return null;
    const mergedSnow = mergeGeometries(parts, false);
    for (const q of parts) q.dispose();
    return mergedSnow;
  }
}

function starShape(outer = 1, inner = 0.42) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? inner : outer;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

function heartShape() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.9);
  s.bezierCurveTo(-1.15, -0.05, -0.92, 0.86, -0.36, 0.86);
  s.bezierCurveTo(-0.12, 0.86, 0, 0.68, 0, 0.54);
  s.bezierCurveTo(0, 0.68, 0.12, 0.86, 0.36, 0.86);
  s.bezierCurveTo(0.92, 0.86, 1.15, -0.05, 0, -0.9);
  return s;
}

export function makeTopper(kind, palette, H) {
  const g = new THREE.Group();
  g.position.y = H + 0.62;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTexture(), color: kind === 'star' ? '#ffe7a3' : '#ffd2df',
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.75,
  }));
  sprite.scale.setScalar(2.7);
  g.add(sprite);
  if (kind === 'heart') {
    const geo = new THREE.ExtrudeGeometry(heartShape(), { depth: 0.18, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 2 });
    geo.center();
    const mesh = new THREE.Mesh(geo, new THREE.MeshMatcapMaterial({
      color: '#ff6b8a', matcap: matcapTexture(), side: THREE.DoubleSide,
    }));
    mesh.scale.setScalar(0.62);
    g.add(mesh);
  } else if (kind === 'bow') {
    const mat = new THREE.MeshMatcapMaterial({ color: '#f04b63', matcap: matcapTexture() });
    for (const side of [-1, 1]) {
      const loop = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.17, 8, 18, Math.PI * 1.35), mat);
      loop.rotation.set(0.25, side * 0.55, side * 0.7);
      loop.position.x = side * 0.42;
      loop.scale.set(1, 0.72, 1);
      g.add(loop);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.55, 7), mat);
      tail.position.set(side * 0.34, -0.48, 0);
      tail.rotation.z = side * 0.45;
      g.add(tail);
    }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 9), mat);
    g.add(knot);
  } else {
    const geo = new THREE.ExtrudeGeometry(starShape(1, 0.43), { depth: 0.2, bevelEnabled: true, bevelSize: 0.07, bevelThickness: 0.05, bevelSegments: 2 });
    geo.center();
    const mesh = new THREE.Mesh(geo, new THREE.MeshMatcapMaterial({
      color: '#ffaa1a', matcap: matcapTexture(), side: THREE.DoubleSide,
    }));
    mesh.scale.setScalar(0.66);
    g.add(mesh);
  }
  return g;
}

export function makeLights(tierData, palette, H, ignite = 0.8) {
  const group = new THREE.Group();
  const colors = LIGHTS[palette];
  // bulbs sit on each skirt's exposed band — the part between its rim and the
  // tier above — instead of orbiting on an imaginary cone
  const dots = [];
  tierData.forEach((t, k) => {
    const h = Math.max(0.2, t.yTop - t.yBot);
    const count = Math.max(5, Math.round(t.rBot * 8.5));
    for (let i = 0; i < count; i++) {
      const v = 0.06 + (i % 3) * 0.09;                      // three loose rows per skirt
      const a = (i / count) * Math.PI * 2 + k * 0.73 + (i % 2) * 0.17;
      const rLin = t.rTop + (t.rBot - t.rTop) * Math.pow(1 - v, 1.12);
      const amp = Math.pow(1 - v, 1.25);
      const r = rLin * (1 + amp * 0.1) + 0.04;
      dots.push({
        x: Math.sin(a) * r, y: t.yBot + v * h, z: Math.cos(a) * r,
        c: colors[(i + k) % colors.length],
      });
    }
  });
  const n = Math.min(150, dots.length);
  const stride = dots.length / Math.max(1, n);
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const c = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const p = dots[Math.floor(i * stride)];
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
    c.set(p.c);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const glow = new THREE.Points(geo, new THREE.PointsMaterial({
    map: glowTexture(), size: 0.52 * (0.78 + 0.34 * ignite), vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.42 + 0.5 * ignite, sizeAttenuation: true,
  }));
  glow.frustumCulled = false;
  group.add(glow);
  const coreGeo = geo.clone();
  const core = new THREE.Points(coreGeo, new THREE.PointsMaterial({
    map: flakeTexture(), size: 0.16, vertexColors: true, transparent: true,
    depthWrite: false, opacity: 0.55 + 0.45 * ignite, sizeAttenuation: true,
  }));
  core.frustumCulled = false;
  group.add(core);
  return group;
}

export function tagTexture(text = 'your logo here') {
  const c = document.createElement('canvas');
  c.width = 300; c.height = 150;
  const x = c.getContext('2d');
  x.fillStyle = '#fffaf0';
  x.beginPath();
  if (x.roundRect) x.roundRect(3, 3, 294, 144, 18); else x.rect(3, 3, 294, 144);
  x.fill();
  x.strokeStyle = '#e2cfae'; x.lineWidth = 4; x.stroke();
  x.fillStyle = '#3b2d5c';
  x.font = '700 28px Onest, system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, 150, 62);
  x.fillStyle = '#8b7aa8';
  x.font = '500 18px Onest, system-ui, sans-serif';
  x.fillText('tap to sponsor', 150, 100);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
