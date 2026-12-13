import { Resvg } from '@resvg/resvg-js';
import { fileURLToPath } from 'node:url';
import { SKIES, TREES, LIGHTS, rng, tiersFor } from './looks.js';

const font = f => fileURLToPath(new URL(`./fonts/${f}`, import.meta.url));
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const W = 1200, H = 630;

const SKIN = ['#f4c7a1', '#e8ae82', '#c98a5e', '#8f5a3c', '#5f3a28', '#f7d7bb', '#d99a6c'];
const HAIR = ['#241b17', '#3d2a1e', '#6b4226', '#a9642e', '#d9a441', '#8d3f4c', '#2b3a55', '#6d5a8c', '#c9c9d6', '#1a1a1a'];
const SHIRT = ['#2f8f83', '#d94f6a', '#3f6fdc', '#e7a13c', '#8458c9', '#4c9a57', '#e06a3c', '#2c3e50', '#c65b9e'];
const BG = ['#ffd7c2', '#c9ecff', '#ffe3f0', '#d9f6dd', '#e8dcff', '#fff0bf', '#ffd9dc', '#cdf3f0'];

function demoFace(i, seed) {
  const r = rng(seed * 977 + 31);
  const bg = BG[i % BG.length], skin = SKIN[Math.floor(r() * SKIN.length)];
  const hair = HAIR[Math.floor(r() * HAIR.length)], shirt = SHIRT[Math.floor(r() * SHIRT.length)];
  const style = Math.floor(r() * 7);
  let s = `<rect width="200" height="200" fill="${bg}"/>`;
  s += `<circle cx="100" cy="212" r="78" fill="${shirt}"/>`;
  s += `<rect x="86" y="138" width="28" height="28" rx="12" fill="${skin}"/>`;
  if (style === 0) s += `<ellipse cx="100" cy="104" rx="63" ry="59" fill="${hair}"/>`;
  if (style === 3) s += `<path d="M42 100q-4 62 18 76q-26-28-12-82z" fill="${hair}"/><path d="M158 100q4 62-18 76q26-28 12-82z" fill="${hair}"/>`;
  s += `<ellipse cx="100" cy="102" rx="48" ry="50" fill="${skin}"/>`;
  s += `<circle cx="53" cy="108" r="10" fill="${skin}"/><circle cx="147" cy="108" r="10" fill="${skin}"/>`;
  if (style === 1 || style === 5) s += `<path d="M52 91q10-52 50-52q42 0 47 50q-18-24-48-24q-29 0-49 26z" fill="${hair}"/>`;
  else if (style === 2) s += `<path d="M52 90q4-48 48-48q44 0 48 48q-20-14-48-14q-27 0-48 14z" fill="${hair}"/>`;
  else if (style === 4) s += `<path d="M50 92q8-54 50-54q42 0 50 54q-24-8-50-8q-26 0-50 8z" fill="${hair}"/><ellipse cx="100" cy="44" rx="22" ry="15" fill="${hair}"/>`;
  else if (style === 3) s += `<path d="M51 92q6-52 49-52q43 0 49 52q-20-20-49-20q-29 0-49 20z" fill="${hair}"/>`;
  else if (style === 6) s += `<path d="M55 86q0-46 45-46q45 0 45 46l-12 10q-2-36-33-36q-31 0-33 36z" fill="${hair}"/>`;
  else s += `<path d="M57 82q12-44 43-44q31 0 43 44q-18-16-43-16q-25 0-43 16z" fill="${hair}"/>`;
  s += `<path d="M72 94q10-6 20-1M108 93q10-5 20 1" stroke="${hair}" stroke-width="5" stroke-linecap="round" fill="none" opacity=".75"/>`;
  s += `<ellipse cx="82" cy="111" rx="5.4" ry="6.6" fill="#241b17"/><ellipse cx="118" cy="111" rx="5.4" ry="6.6" fill="#241b17"/>`;
  if (style === 2 || style === 5) s += `<g fill="none" stroke="#2d2a33" stroke-width="4"><circle cx="82" cy="111" r="15"/><circle cx="118" cy="111" r="15"/><path d="M97 111h6M67 108l-12-4M133 108l12-4"/></g>`;
  s += `<path d="M84 136q16 14 32 0" stroke="#7a3a34" stroke-width="5" stroke-linecap="round" fill="none"/>`;
  s += `<circle cx="70" cy="128" r="9" fill="#ef7d7d" opacity=".28"/><circle cx="130" cy="128" r="9" fill="#ef7d7d" opacity=".28"/>`;
  if (i % 9 === 2) s += `<path d="M44 76h112l-8-22q-48-20-96 0z" fill="#d94f6a"/><rect x="40" y="70" width="120" height="16" rx="8" fill="#fff6ec"/><circle cx="100" cy="38" r="11" fill="#fff6ec"/>`;
  if (i % 11 === 4) s += `<path d="M52 70q10-46 48-46q38 0 48 46q-24-8-48-8q-24 0-48 8z" fill="#2f8f83"/><rect x="48" y="58" width="104" height="16" rx="8" fill="#e9fff8"/>`;
  if (i % 13 === 7) s += `<circle cx="60" cy="112" r="9" fill="#f3c551"/><circle cx="140" cy="112" r="9" fill="#f3c551"/>`;
  if (i % 8 === 5) s += `<circle cx="78" cy="114" r="5" fill="#241b17"/><circle cx="122" cy="114" r="5" fill="#241b17"/>`;
  return s;
}

function demoSvg(i, cx, cy, r) {
  const clip = `dc${i}`;
  return `<clipPath id="${clip}"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>` +
    `<g clip-path="url(#${clip})"><g transform="translate(${cx - r} ${cy - r}) scale(${(r * 2) / 200})">${demoFace(i, i + 5)}</g></g>`;
}

function tierPath(cx, yTop, yBot, wTop, wBot, bumps) {
  const d = [`M${cx - wTop} ${yTop}`];
  d.push(`C${cx - wTop - 12} ${yTop + (yBot - yTop) * 0.32} ${cx - wBot + 22} ${yBot - 30} ${cx - wBot} ${yBot}`);
  for (let i = 0; i < bumps; i++) {
    const x0 = cx - wBot + (2 * wBot * i) / bumps;
    const x1 = cx - wBot + (2 * wBot * (i + 0.5)) / bumps;
    const x2 = cx - wBot + (2 * wBot * (i + 1)) / bumps;
    d.push(`Q${x1} ${yBot + 17 + (i % 2) * 8} ${x2} ${yBot}`);
  }
  d.push(`C${cx + wBot - 22} ${yBot - 30} ${cx + wTop + 12} ${yTop + (yBot - yTop) * 0.32} ${cx + wTop} ${yTop}`);
  d.push('Z');
  return d.join(' ');
}

function faceOrn(f, x, y, R, isTop, i) {
  const ring = isTop ? '#ffd24d' : '#ffffff';
  let s = `<circle cx="${x}" cy="${y + 5}" r="${R + (isTop ? 7 : 4)}" fill="#1b1630" opacity=".2"/>`;
  s += `<circle cx="${x}" cy="${y}" r="${R + (isTop ? 6 : 3)}" fill="${ring}"/>`;
  if (isTop) s += `<circle cx="${x}" cy="${y}" r="${R + 1}" fill="#fff6d6"/>`;
  if (f.img) {
    const clip = `fc${i}`;
    const b64 = Buffer.from(f.img).toString('base64');
    s += `<clipPath id="${clip}"><circle cx="${x}" cy="${y}" r="${R}"/></clipPath>`;
    s += `<g clip-path="url(#${clip})"><image x="${x - R}" y="${y - R}" width="${R * 2}" height="${R * 2}" preserveAspectRatio="xMidYMid slice" href="data:${f.type};base64,${b64}"/></g>`;
  } else if (f.demo != null) {
    s += demoSvg(f.demo + (isTop ? 40 : 0), x, y, R);
  } else {
    const cols = ['#c8324a', '#2f8f83', '#3f6fdc', '#e08b2c', '#8458c9', '#d94f6a'];
    s += `<circle cx="${x}" cy="${y}" r="${R}" fill="${cols[i % cols.length]}"/>`;
    s += `<text x="${x}" y="${y + R * 0.37}" font-family="Bagel Fat One" font-size="${R * 1.05}" fill="#fff" text-anchor="middle">${esc((f.handle || '?')[0].toUpperCase())}</text>`;
  }
  return s;
}

// The picture X shows for a link: tree on the right with the real faces, words on the left.
export function renderCard({ handle, look, faces = [], total = 0, demo = false, top = 0 }) {
  const sky = SKIES[look.sky], tree = TREES[look.tree], lights = LIGHTS[look.lights], r = rng(demo ? 21 : 7);
  const cx = 872, topY = 58, botY = 566;
  const baseHalf = 248;
  const halfAt = y => 18 + ((y - topY) / (botY - topY)) * baseHalf;
  const tiers = demo ? 5 : Math.max(4, tiersFor(total));
  const tierH = (botY - topY) / tiers;

  let s = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}"><defs>
  <linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky.top}"/><stop offset=".55" stop-color="${sky.mid}"/><stop offset="1" stop-color="${sky.low}"/></linearGradient>
  <radialGradient id="sun" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="${sky.sun}" stop-opacity=".8"/><stop offset=".55" stop-color="${sky.sun}" stop-opacity=".18"/><stop offset="1" stop-color="${sky.sun}" stop-opacity="0"/></radialGradient>
  <radialGradient id="g"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset=".28" stop-color="${lights[0]}" stop-opacity=".55"/><stop offset="1" stop-color="${lights[0]}" stop-opacity="0"/></radialGradient>
  <linearGradient id="ground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sky.snow}"/><stop offset="1" stop-color="${sky.snow}" stop-opacity=".72"/></linearGradient>
  <clipPath id="c" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>
  <rect width="${W}" height="${H}" fill="url(#s)"/>`;

  s += `<ellipse cx="${cx + 40}" cy="600" rx="620" ry="240" fill="url(#sun)" opacity=".6"/>`;
  for (let i = 0; i < (sky.stars ? 110 : 22); i++) {
    const x = r() * W, y = r() * 510, rad = 0.8 + r() * (sky.stars ? 2.5 : 1.3);
    s += `<circle cx="${x}" cy="${y}" r="${rad}" fill="#fff" opacity="${0.25 + r() * 0.6}"/>`;
  }
  s += `<ellipse cx="120" cy="632" rx="430" ry="130" fill="${sky.snow}" opacity=".3"/>`;
  s += `<ellipse cx="1120" cy="650" rx="520" ry="165" fill="${sky.snow}" opacity=".42"/>`;
  s += `<ellipse cx="880" cy="705" rx="870" ry="155" fill="url(#ground)"/>`;
  s += `<rect x="${cx - 23}" y="518" width="46" height="58" rx="10" fill="#5d3b2a"/>`;

  // tree: stacked soft boughs, bottom first
  for (let k = 0; k < tiers; k++) {
    const y0 = topY + k * tierH, y1 = Math.min(botY, y0 + tierH * 1.14);
    const wTop = halfAt(y0) * 0.5, wBot = halfAt(y1);
    const c0 = tree[0], c1 = tree[1], c2 = tree[2], c3 = tree[3];
    s += `<path d="${tierPath(cx, y0 + 7, y1 + 7, wTop, wBot, 9)}" fill="${c0}" opacity=".5"/>`;
    s += `<path d="${tierPath(cx, y0, y1, wTop, wBot, 9)}" fill="${c1}"/>`;
    s += `<path d="${tierPath(cx, y0 + 11, y1 - 25, wTop * 0.88, wBot * 0.83, 8)}" fill="${c2}" opacity=".55"/>`;
    // drooping branch strokes give the flat shapes some texture
    const strokes = 9;
    for (let i = 0; i < strokes; i++) {
      const u = (i + 0.5) / strokes, x0 = cx + (u - 0.5) * wTop * 1.2;
      const x1 = cx + (u - 0.5) * wBot * 1.8;
      s += `<path d="M${x0} ${y0 + 18}Q${(x0 + x1) / 2} ${y1 - 34} ${x1} ${y1 - 8}" stroke="${r() < .3 ? c3 : c2}" stroke-width="${5 + r() * 5}" stroke-linecap="round" fill="none" opacity="${0.35 + r() * 0.35}"/>`;
    }
    // thick branch tips along the rim
    const tips = 16;
    for (let i = 0; i < tips; i++) {
      const u = (i + 0.5) / tips, x = cx - wBot + 2 * wBot * u;
      const yy = y1 + Math.sin(u * Math.PI) * 3;
      s += `<ellipse cx="${x}" cy="${yy}" rx="${12 + r() * 9}" ry="${7 + r() * 5}" fill="${r() < 0.35 ? c3 : c2}"/>`;
    }
    // snow resting on the upper shoulder
    const snows = 9;
    for (let i = 0; i < snows; i++) {
      if (r() < 0.28) continue;
      const u = (i + 0.5) / snows;
      const x = cx + (u - 0.5) * (wTop * 2.15);
      const yy = y0 + 4 + Math.abs(u - 0.5) * 18;
      s += `<ellipse cx="${x}" cy="${yy}" rx="${7 + r() * 8}" ry="${4 + r() * 4}" fill="#fff" opacity="${0.75 + r() * 0.25}"/>`;
    }
  }

  // lights in a loose spiral
  for (let i = 0; i < 78; i++) {
    const t = i / 78, y = topY + 30 + t * (botY - topY - 42);
    const x = cx + Math.sin(t * 33 + 1.2) * halfAt(y) * 0.92;
    const c = lights[i % lights.length];
    s += `<circle cx="${x}" cy="${y}" r="16" fill="url(#g)" opacity="${0.55 + r() * 0.45}"/><circle cx="${x}" cy="${y}" r="3.2" fill="${c}"/>`;
  }

  // topper
  const starY = topY + 6;
  if (look.topper === 'star') {
    const star = Array.from({ length: 10 }, (_, i) => {
      const a = i * Math.PI / 5 - Math.PI / 2, q = i % 2 ? 17 : 42;
      return `${cx + Math.cos(a) * q},${starY + Math.sin(a) * q}`;
    }).join(' ');
    s += `<circle cx="${cx}" cy="${starY}" r="88" fill="url(#g)"/><polygon points="${star}" fill="#ffd24d"/>`;
  } else if (look.topper === 'heart') {
    s += `<circle cx="${cx}" cy="${starY + 30}" r="76" fill="url(#g)"/><path d="M${cx} ${starY + 62}c-64-42-43-86-16-80 10 2 16 13 16 19 0-6 6-17 16-19 27-6 48 38-16 80z" fill="#ff4d6d"/>`;
  } else {
    s += `<circle cx="${cx}" cy="${starY + 26}" r="74" fill="url(#g)"/><path d="M${cx} ${starY + 24}l-58-30v60zM${cx} ${starY + 24}l58-30v60zM${cx - 7} ${starY + 26}l-22 62 24-9zM${cx + 7} ${starY + 26}l22 62-24-9z" fill="#e5304a"/><circle cx="${cx}" cy="${starY + 24}" r="13" fill="#b81f37"/>`;
  }

  // faces: up to five bigger faces in a gold-ringed crown, the rest down the tree
  const all = faces.slice(0, 17);
  const crownN = Math.min(5, Math.max(0, top), all.length);
  const crown = all.slice(0, crownN), rest = all.slice(crownN);
  crown.forEach((f, i) => {
    const u = crownN === 1 ? 0.5 : i / (crownN - 1);
    const x = cx + (u - 0.5) * 226;
    const y = 274 - Math.cos((u - 0.5) * Math.PI) * 30;
    s += faceOrn(f, x, y, 36, true, i);
  });
  const rows = [
    { y: 330, n: 2, w: 92, R: 35 },
    { y: 408, n: 3, w: 140, R: 35 },
    { y: 486, n: 3, w: 176, R: 36 },
    { y: 552, n: 4, w: 208, R: 36 },
  ];
  let idx = 0;
  for (const row of rows) {
    for (let i = 0; i < row.n && idx < rest.length; i++, idx++) {
      const u = row.n === 1 ? 0.5 : i / (row.n - 1);
      const x = cx + (u - 0.5) * row.w * 2;
      s += faceOrn(rest[idx], x, row.y + (i % 2) * 6, row.R, false, idx + 5);
    }
    if (idx >= rest.length) break;
  }
  if (total > all.length) {
    s += `<g transform="translate(${cx + 118} 574)"><rect width="96" height="40" rx="20" fill="#1b1630" opacity=".55"/><text x="48" y="27" font-family="Onest" font-size="19" fill="#fff" text-anchor="middle">+${total - all.length}</text></g>`;
  }

  // words
  const name = '@' + handle;
  const title = demo ? null : `${name}'s tree`;
  const t = (x, y, sz, txt, fam = 'Bagel Fat One', fill = sky.ink) => `<text x="${x}" y="${y}" font-family="${fam}" font-size="${sz}" fill="${fill}">${esc(txt)}</text>`;
  if (demo) {
    s += t(62, 250, 74, 'your oomfs') + t(62, 330, 74, 'as ornaments');
    s += t(64, 396, 30, 'make a tree in one tap. spin it if you dare.', 'Onest');
  } else {
    const size = Math.min(84, (640 / Math.max(8, title.length)) * 1.42);
    s += t(60, 258, size, title);
    s += t(64, 336, 31, total ? `${total} oomf${total === 1 ? '' : 's'} on it. get on it.` : 'nobody on it yet. be first.', 'Onest');
  }
  const pillY = demo ? 438 : 386;
  s += `<g transform="translate(62 ${pillY})"><rect width="${demo ? 216 : 206}" height="58" rx="29" fill="${demo ? '#ff6b6b' : '#1f8a50'}"/>${t(28, 39, 27, demo ? 'make a tree' : 'get on it', 'Onest', '#ffffff')}</g>`;
  s += `</svg>`;
  return new Resvg(s, {
    font: { fontFiles: [font('Bagel.ttf'), font('Onest-Bold.ttf')], loadSystemFonts: false, defaultFontFamily: 'Onest' },
  }).render().asPng();
}
