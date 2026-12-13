import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LIGHTS } from '../looks.js';
import { seeded } from './demo.js';

let _glow = null, _flake = null;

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

// One layer of the tree: a slim cone for the body, plus rings of fat bough
// blobs around the rim. The blobs are what make it read as branches.
export function buildTier({ rBot, rTop, yBot, yTop, palette, tier, seed }) {
  const rand = seeded(seed + tier * 131);
  const h = Math.max(0.4, yTop - yBot);
  const rAt = u => rBot + (rTop - rBot) * u;
  const parts = [];
  const snow = [];

  const core = new THREE.CylinderGeometry(Math.max(0.14, rTop * 1.02), rBot * 0.94, h, 40, 2, true);
  core.translate(0, (yBot + yTop) / 2, 0);
  paint(core, palette[2], palette[0], yBot, yTop);
  parts.push(core);

  const ring = (count, y, r, sx, sy, sz, snowChance, tint) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (tier % 2) * (Math.PI / count) * 0.5 + (rand() - 0.5) * 0.05;
      const hx = sx * (0.95 + rand() * 0.12);
      const hy = sy * (0.92 + rand() * 0.16);
      const hz = sz * (0.95 + rand() * 0.12);
      const blob = new THREE.SphereGeometry(1, 7, 5);
      blob.scale(hx, hy, hz);
      blob.translate(0, 0, r);
      blob.rotateY(a);
      blob.translate(0, y, 0);
      const v = rand();
      paintFlat(blob, v < 0.1 ? palette[3] : v < 0.38 ? palette[1] : tint);
      parts.push(blob);
      if (rand() < snowChance) {
        const cap = new THREE.SphereGeometry(1, 6, 4);
        cap.scale(hx * 0.86, hy * 0.22, hz * 0.86);
        cap.translate(0, 0, r);
        cap.rotateY(a);
        cap.translate(0, y + hy * 0.9, 0);
        paintFlat(cap, '#fdfdff');
        snow.push(cap);
      }
    }
  };

  const n = Math.max(7, Math.round((Math.PI * 2 * rBot) / 1.06));
  // the big scalloped rim of the layer
  ring(n, yBot + h * 0.07, rAt(0.07) * 0.97, 0.52, 0.3, 0.57, 0.28, palette[2]);
  // a few tufts partway up so the flank isn't bare
  ring(Math.max(3, Math.round(n * 0.5)), yBot + h * 0.52, rAt(0.52) * 0.92, 0.34, 0.2, 0.4, 0.08, palette[1]);

  // painted needles so the silhouette isn't perfectly smooth
  const needles = Math.round(6 + rBot * 2.4);
  for (let i = 0; i < needles; i++) {
    const u = 0.14 + rand() * 0.76;
    const rr = rAt(u) * 0.96;
    const a = rand() * Math.PI * 2;
    const twig = new THREE.SphereGeometry(1, 5, 4);
    const len = 0.16 + rand() * 0.12;
    twig.scale(0.06 + rand() * 0.03, 0.04 + rand() * 0.025, len);
    twig.translate(0, 0, rr + len * 0.35);
    twig.rotateY(a);
    twig.translate(0, yBot + 0.14 + u * (h - 0.24), 0);
    paintFlat(twig, rand() < 0.25 ? palette[3] : rand() < 0.65 ? palette[2] : palette[1]);
    parts.push(twig);
  }

  const geo = mergeGeometries(parts, false);
  for (const q of parts) q.dispose();
  const snowGeo = snow.length ? mergeGeometries(snow, false) : null;
  for (const q of snow) q.dispose();
  return { geo, snow: snowGeo };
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
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: '#ff4d6d', emissive: '#d61f45', emissiveIntensity: 0.45, roughness: 0.35, metalness: 0.05, side: THREE.DoubleSide,
    }));
    mesh.scale.setScalar(0.62);
    g.add(mesh);
  } else if (kind === 'bow') {
    const mat = new THREE.MeshStandardMaterial({ color: '#e5304a', emissive: '#8d0f24', emissiveIntensity: 0.3, roughness: 0.38, metalness: 0.1 });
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
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({
      color: '#ffd24d', emissive: '#ffab1f', emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.25, side: THREE.DoubleSide,
    }));
    mesh.scale.setScalar(0.66);
    g.add(mesh);
  }
  return g;
}

export function makeLights(tierData, palette, H) {
  const group = new THREE.Group();
  const n = Math.min(150, 44 + tierData.length * 13);
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  const colors = LIGHTS[palette];
  const radiusAt = y => {
    const t = Math.max(0, Math.min(1, (y - 0.45) / Math.max(0.1, H - 0.45)));
    const R = tierData[0]?.baseR || 2.4;
    return (R * Math.pow(1 - t, 0.94) + 0.6 * t) * 1.015 + 0.03;
  };
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const y = 1.0 + t * (H - 1.6);
    const a = i * 2.42 + Math.sin(i * 1.7) * 0.25;
    const r = radiusAt(y);
    pos[i * 3] = Math.sin(a) * r;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = Math.cos(a) * r;
    const c = new THREE.Color(colors[i % colors.length]);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const glow = new THREE.Points(geo, new THREE.PointsMaterial({
    map: glowTexture(), size: 0.4, vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.7, sizeAttenuation: true,
  }));
  glow.frustumCulled = false;
  group.add(glow);
  const coreGeo = geo.clone();
  const core = new THREE.Points(coreGeo, new THREE.PointsMaterial({
    map: flakeTexture(), size: 0.13, vertexColors: true, transparent: true,
    depthWrite: false, opacity: 0.95, sizeAttenuation: true,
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
