import fs from 'node:fs';
import { renderCard } from '../card.js';
import { DEFAULT_LOOK } from '../looks.js';

fs.writeFileSync('test-card-home.png', renderCard({
  handle: 'you', look: DEFAULT_LOOK, total: 25, demo: true,
  faces: Array.from({ length: 17 }, (_, i) => ({ handle: 'demo' + i, demo: i })), top: 2,
}));

const j = await fetch('https://api.vxtwitter.com/nasa').then(r => r.json());
const u = j.profile_image_url.replace(/_(normal|bigger|mini|200x200|400x400)\.(jpg|jpeg|png|webp)/i, '_400x400.$2');
const img = Buffer.from(await (await fetch(u)).arrayBuffer());
fs.writeFileSync('test-card-real.png', renderCard({
  handle: 'nasa', look: DEFAULT_LOOK, total: 17,
  faces: [{ handle: 'nasa', img, type: 'image/jpeg' }, ...['elonmusk', 'sama', 'dril', 'jack', 'taylorswift13', 'barackobama', 'billgates', 'neymarjr', 'cristiano'].map(h => ({ handle: h }))],
  top: 3,
}));
console.log('ok');
