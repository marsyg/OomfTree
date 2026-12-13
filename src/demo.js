// Simple drawn faces for the demo tree. Not real people.
export const DEMO_HANDLES = [
  'maya', 'theo', 'june', 'ravi', 'noor', 'eli', 'suki', 'milo', 'ada', 'finn',
  'zara', 'leo', 'ines', 'kai', 'opal', 'remy', 'tess', 'nico', 'yara', 'sol',
  'wren', 'amos', 'lila', 'jules', 'mika',
];

export function demoMembers() {
  return DEMO_HANDLES.map((handle, i) => ({
    key: `demo-${i}`, handle, demo: i, top: i < 2, id: null,
  }));
}

const SKIN = ['#f4c7a1', '#e8ae82', '#c98a5e', '#8f5a3c', '#5f3a28', '#f7d7bb', '#d99a6c'];
const HAIR = ['#241b17', '#3d2a1e', '#6b4226', '#a9642e', '#d9a441', '#8d3f4c', '#2b3a55', '#6d5a8c', '#c9c9d6', '#1a1a1a'];
const SHIRT = ['#2f8f83', '#d94f6a', '#3f6fdc', '#e7a13c', '#8458c9', '#4c9a57', '#e06a3c', '#2c3e50', '#c65b9e'];
const BG = ['#ffd7c2', '#c9ecff', '#ffe3f0', '#d9f6dd', '#e8dcff', '#fff0bf', '#ffd9dc', '#cdf3f0'];

export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function dot(ctx, x, y, r, fill) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
}

function oval(ctx, x, y, rx, ry, fill, rot = 0) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
}

// Draws in a 200 x 200 box.
export function drawDemoFace(ctx, i) {
  const r = seeded(i * 977 + 31);
  const bg = BG[i % BG.length], skin = SKIN[Math.floor(r() * SKIN.length)];
  const hair = HAIR[Math.floor(r() * HAIR.length)], shirt = SHIRT[Math.floor(r() * SHIRT.length)];
  const style = Math.floor(r() * 7);

  ctx.fillStyle = bg; ctx.fillRect(0, 0, 200, 200);
  oval(ctx, 100, 214, 80, 76, shirt);
  ctx.fillStyle = skin; ctx.beginPath();
  ctx.roundRect ? ctx.roundRect(86, 136, 28, 30, 12) : ctx.rect(86, 136, 28, 30);
  ctx.fill();

  if (style === 0) oval(ctx, 100, 104, 63, 59, hair);
  if (style === 3) {
    ctx.fillStyle = hair;
    ctx.beginPath(); ctx.moveTo(42, 100); ctx.quadraticCurveTo(38, 162, 60, 176);
    ctx.quadraticCurveTo(34, 148, 48, 96); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(158, 100); ctx.quadraticCurveTo(162, 162, 140, 176);
    ctx.quadraticCurveTo(166, 148, 152, 96); ctx.closePath(); ctx.fill();
  }
  oval(ctx, 100, 102, 48, 50, skin);
  dot(ctx, 53, 108, 10, skin); dot(ctx, 147, 108, 10, skin);

  ctx.fillStyle = hair;
  ctx.beginPath();
  if (style === 1 || style === 5) {
    ctx.moveTo(52, 91); ctx.quadraticCurveTo(62, 39, 102, 39);
    ctx.quadraticCurveTo(144, 39, 149, 89); ctx.quadraticCurveTo(131, 65, 101, 65);
    ctx.quadraticCurveTo(72, 65, 52, 91);
  } else if (style === 2) {
    ctx.moveTo(52, 90); ctx.quadraticCurveTo(56, 42, 100, 42);
    ctx.quadraticCurveTo(144, 42, 148, 90); ctx.quadraticCurveTo(128, 76, 100, 76);
    ctx.quadraticCurveTo(73, 76, 52, 90);
  } else if (style === 4) {
    ctx.moveTo(50, 92); ctx.quadraticCurveTo(58, 38, 100, 38);
    ctx.quadraticCurveTo(142, 38, 150, 92); ctx.quadraticCurveTo(126, 84, 100, 84);
    ctx.quadraticCurveTo(74, 84, 50, 92);
  } else if (style === 3) {
    ctx.moveTo(51, 92); ctx.quadraticCurveTo(57, 40, 100, 40);
    ctx.quadraticCurveTo(143, 40, 149, 92); ctx.quadraticCurveTo(129, 72, 100, 72);
    ctx.quadraticCurveTo(71, 72, 51, 92);
  } else if (style === 6) {
    ctx.moveTo(55, 86); ctx.quadraticCurveTo(55, 40, 100, 40);
    ctx.quadraticCurveTo(145, 40, 145, 86); ctx.lineTo(133, 96);
    ctx.quadraticCurveTo(131, 60, 100, 60); ctx.quadraticCurveTo(69, 60, 67, 96);
  } else {
    ctx.moveTo(57, 82); ctx.quadraticCurveTo(69, 38, 100, 38);
    ctx.quadraticCurveTo(131, 38, 143, 82); ctx.quadraticCurveTo(125, 66, 100, 66);
    ctx.quadraticCurveTo(75, 66, 57, 82);
  }
  ctx.closePath(); ctx.fill();
  if (style === 4) oval(ctx, 100, 44, 22, 15, hair);

  // brows
  ctx.strokeStyle = hair; ctx.lineWidth = 5; ctx.lineCap = 'round'; ctx.globalAlpha = 0.75;
  ctx.beginPath(); ctx.moveTo(72, 94); ctx.quadraticCurveTo(82, 88, 92, 93);
  ctx.moveTo(108, 93); ctx.quadraticCurveTo(118, 88, 128, 94); ctx.stroke();
  ctx.globalAlpha = 1;

  // eyes
  oval(ctx, 82, 111, 5.4, 6.6, '#241b17');
  oval(ctx, 118, 111, 5.4, 6.6, '#241b17');
  dot(ctx, 84, 109, 1.6, '#fff'); dot(ctx, 120, 109, 1.6, '#fff');

  // glasses
  if (style === 2 || style === 5) {
    ctx.strokeStyle = '#2d2a33'; ctx.lineWidth = 4; ctx.fillStyle = 'rgba(255,255,255,.12)';
    dot(ctx, 82, 111, 16, 'rgba(255,255,255,.10)'); dot(ctx, 118, 111, 16, 'rgba(255,255,255,.10)');
    ctx.beginPath(); ctx.arc(82, 111, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.arc(118, 111, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(98, 111); ctx.lineTo(102, 111);
    ctx.moveTo(66, 108); ctx.lineTo(54, 104); ctx.moveTo(134, 108); ctx.lineTo(146, 104); ctx.stroke();
  }

  // smile + blush
  ctx.strokeStyle = '#7a3a34'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(84, 136); ctx.quadraticCurveTo(100, 150, 116, 136); ctx.stroke();
  ctx.globalAlpha = 0.28; dot(ctx, 70, 128, 9, '#ef7d7d'); dot(ctx, 130, 128, 9, '#ef7d7d');
  ctx.globalAlpha = 1;

  // hats and little extras
  if (i % 9 === 2) {
    ctx.fillStyle = '#d94f6a';
    ctx.beginPath(); ctx.moveTo(44, 76); ctx.lineTo(156, 76); ctx.lineTo(148, 54);
    ctx.quadraticCurveTo(100, 34, 52, 54); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff6ec'; ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(40, 70, 120, 16, 8) : ctx.rect(40, 70, 120, 16);
    ctx.fill(); dot(ctx, 100, 38, 11, '#fff6ec');
  }
  if (i % 11 === 4) {
    ctx.fillStyle = '#2f8f83';
    ctx.beginPath(); ctx.moveTo(52, 70); ctx.quadraticCurveTo(62, 24, 100, 24);
    ctx.quadraticCurveTo(138, 24, 148, 70); ctx.quadraticCurveTo(124, 62, 100, 62);
    ctx.quadraticCurveTo(76, 62, 52, 70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e9fff8'; ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(48, 58, 104, 16, 8) : ctx.rect(48, 58, 104, 16);
    ctx.fill();
  }
  if (i % 13 === 7) { dot(ctx, 60, 112, 9, '#f3c551'); dot(ctx, 140, 112, 9, '#f3c551'); }
}
