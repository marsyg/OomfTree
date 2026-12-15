// Generates docs/architecture.html — a printable system diagram of the app.
// Run: node scripts/diagram.mjs

import { writeFileSync, mkdirSync } from 'node:fs';

const PAPER = '#f7f5ef';
const INK = '#161a23';
const MUT = '#5f6472';
const SOFT = '#8b8f9b';
const LINE = '#ddd6c8';
const CARD = '#ffffff';
const ACC = '#1c7a58';
const DUSK = '#6a5bb8';
const GOLD = '#a9741a';

const W = 1460;
const PAD = 44;
const GAP = 16;
const INNER = 24;
const LINE_H = 17;
const WRAP = 50;

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mono = 'ui-monospace, SFMono-Regular, Consolas, monospace';
const sans = 'ui-sans-serif, system-ui, "Segoe UI", sans-serif';

function wrap(text, max = WRAP) {
  if (!text) return [''];
  const out = [];
  let cur = '';
  for (const word of String(text).split(' ')) {
    if (!cur) cur = word;
    else if ((cur + ' ' + word).length <= max) cur += ' ' + word;
    else { out.push(cur); cur = word; }
  }
  if (cur) out.push(cur);
  return out;
}

function measure(c, w = cw4) {
  let rows = 0;
  for (const l of c.lines) {
    if (!l) { rows += 0.55; continue; }
    const isMono = l.startsWith('`');
    const text = isMono ? l.replace(/`/g, '') : l;
    rows += wrap(text, lim(w, isMono)).length;
  }
  const head = c.sub ? 2 : 1;
  return 30 + head * 16 + 16 + rows * LINE_H + 14;
}

function lim(w, isMono) {
  return Math.floor((w - 36) / (isMono ? 6.15 : 5.6));
}

function card(x, y, w, c, forceH) {
  const head = c.sub ? 2 : 1;
  const h = forceH || measure(c, w);
  let s = `<g><rect x="${x}" y="${y}" width="${w}" height="${h.toFixed(0)}" rx="12" fill="${CARD}" stroke="${LINE}"/>`;
  s += `<circle cx="${x + 20}" cy="${y + 24}" r="4" fill="${c.accent || ACC}"/>`;
  s += `<text x="${x + 34}" y="${y + 29}" font-family="${sans}" font-size="14" font-weight="700" fill="${INK}">${esc(c.title)}</text>`;
  if (c.sub) {
    s += `<text x="${x + 34}" y="${y + 45}" font-family="${mono}" font-size="10.5" fill="${SOFT}">${esc(c.sub)}</text>`;
  }
  let ty = y + 30 + head * 16 + 14;
  for (const l of c.lines) {
    if (!l) { ty += LINE_H * 0.55; continue; }
    const isMono = l.startsWith('`');
    const text = isMono ? l.replace(/`/g, '') : l;
    for (const part of wrap(text, lim(w, isMono))) {
      s += `<text x="${x + 18}" y="${ty.toFixed(1)}" font-family="${isMono ? mono : sans}" font-size="${isMono ? 10.3 : 11.2}" fill="${isMono ? ACC : MUT}">${esc(part)}</text>`;
      ty += LINE_H;
    }
  }
  s += '</g>';
  return { svg: s, h };
}

function row(xs, y, w, cards) {
  const h = Math.max(...cards.map(c => measure(c, w)));
  return { svg: cards.map((c, i) => card(xs[i], y, w, c, h).svg).join(''), h };
}

function zoneHeader(x, y, label, note, w = W - PAD * 2) {
  const head = `<text x="${x}" y="${y}" font-family="${sans}" font-size="11" font-weight="700" letter-spacing="1.6" fill="${SOFT}">${esc(label.toUpperCase())}</text>`;
  if (!note) return head;
  const nx = x + label.length * 7.4 + 26;
  const avail = Math.floor((w - (nx - x)) / 5.5);
  const txt = note.length > avail ? wrap(note, avail).join(' ') : note;
  return head + `<text x="${nx}" y="${y}" font-family="${sans}" font-size="11.5" fill="${MUT}">${esc(txt)}</text>`;
}

// a plain 3-column table: thing / value / why
function table(x, y, w, cols, rows) {
  const padX = 16, lineH = 15, rowPad = 9, hh = 34;
  const xs = [];
  let ax = x;
  for (const c of cols) { xs.push(ax); ax += c.w; }
  let bodySvg = '';
  let cy = y + hh;
  rows.forEach((r, ri) => {
    const cells = r.map((txt, ci) => {
      const isMono = typeof txt === 'string' && txt.startsWith('`');
      const text = isMono ? txt.replace(/`/g, '') : String(txt);
      return { lines: wrap(text, lim(cols[ci].w - 28, isMono)), mono: isMono };
    });
    const maxLines = Math.max(...cells.map(c => c.lines.length));
    const rh = rowPad * 2 + maxLines * lineH;
    if (ri % 2 === 1) bodySvg += `<rect x="${x}" y="${cy}" width="${w}" height="${rh}" fill="#fbfaf6"/>`;
    cells.forEach((c, ci) => {
      let ty = cy + rowPad + 11;
      for (const ln of c.lines) {
        const color = ci === 1 ? (c.mono ? ACC : INK) : ci === 0 ? INK : MUT;
        const fam = c.mono ? mono : sans;
        const weight = ci === 2 ? 400 : 600;
        bodySvg += `<text x="${xs[ci] + padX}" y="${ty}" font-family="${fam}" font-size="${c.mono ? 10.4 : 11.2}" font-weight="${weight}" fill="${color}">${esc(ln)}</text>`;
        ty += lineH;
      }
    });
    bodySvg += `<line x1="${x}" y1="${cy + rh}" x2="${x + w}" y2="${cy + rh}" stroke="${LINE}" stroke-width="1"/>`;
    cy += rh;
  });
  let headSvg = '';
  cols.forEach((c, ci) => {
    headSvg += `<text x="${xs[ci] + padX}" y="${y + 21}" font-family="${sans}" font-size="10" font-weight="700" letter-spacing="1.2" fill="${SOFT}">${esc(c.label.toUpperCase())}</text>`;
  });
  const h = cy - y;
  const box = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${CARD}" stroke="${LINE}"/>`;
  return { svg: box + headSvg + bodySvg, h };
}

// numbered steps flowing left to right, wrapping onto new lines
function steps(x, y, w, items, accent, cols = 4) {
  const gap = 28;
  const bw = (w - gap * (cols - 1)) / cols;
  const maxChars = Math.floor((bw - 32) / 5.45);
  const prepared = items.map(it => ({ who: it.who, lines: wrap(it.what, maxChars) }));
  const rowCount = Math.ceil(items.length / cols);
  let s = '';
  let cy = y;
  for (let r = 0; r < rowCount; r++) {
    const slice = prepared.slice(r * cols, r * cols + cols);
    const ml = Math.max(...slice.map(p => p.lines.length));
    const bh = 42 + ml * 15 + 8;
    slice.forEach((p, c) => {
      const i = r * cols + c;
      const bx = x + c * (bw + gap), by = cy;
      s += `<rect x="${bx}" y="${by}" width="${bw}" height="${bh}" rx="11" fill="${CARD}" stroke="${LINE}"/>`;
      s += `<circle cx="${bx + 21}" cy="${by + 21}" r="10.5" fill="${accent}"/>`;
      s += `<text x="${bx + 21}" y="${by + 25}" text-anchor="middle" font-family="${sans}" font-size="10.8" font-weight="700" fill="#fff">${i + 1}</text>`;
      s += `<text x="${bx + 40}" y="${by + 25}" font-family="${sans}" font-size="12.2" font-weight="700" fill="${INK}">${esc(p.who)}</text>`;
      let ty = by + 46;
      for (const ln of p.lines) {
        s += `<text x="${bx + 16}" y="${ty}" font-family="${sans}" font-size="11" fill="${MUT}">${esc(ln)}</text>`;
        ty += 15;
      }
      if (c < cols - 1 && i < items.length - 1) {
        const ay = by + 30;
        s += `<line x1="${bx + bw + 5}" y1="${ay}" x2="${bx + bw + gap - 6}" y2="${ay}" stroke="${SOFT}" stroke-width="1.5" marker-end="url(#gArrow)"/>`;
      }
    });
    cy += bh + 16;
  }
  return { svg: s, h: cy - y - 16 };
}

// small box used for the runtime topology chain
function topoBox(x, y, w, h, { title, sub, lines, accent = ACC }) {
  let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${CARD}" stroke="${LINE}"/>`;
  s += `<text x="${x + 16}" y="${y + 26}" font-family="${sans}" font-size="13.5" font-weight="700" fill="${INK}">${esc(title)}</text>`;
  s += `<text x="${x + 16}" y="${y + 42}" font-family="${mono}" font-size="10.3" fill="${accent}">${esc(sub)}</text>`;
  let ty = y + 62;
  for (const ln of lines) {
    s += `<text x="${x + 16}" y="${ty}" font-family="${sans}" font-size="10.8" fill="${MUT}">${esc(ln)}</text>`;
    ty += 15;
  }
  return s;
}

let y = 0;
let body = '';

// ------------------------------------------------------------------ header
body += `<text x="${PAD}" y="52" font-family="${sans}" font-size="27" font-weight="800" fill="${INK}">oomfmas — system design</text>`;
body += `<text x="${PAD}" y="76" font-family="${sans}" font-size="12.5" fill="${MUT}">a 3d christmas tree whose ornaments are x profile pictures. one node process, one sqlite file, one docker volume, no framework, no login.</text>`;

// legend
{
  const items = [['core + data', ACC], ['faces + media', DUSK], ['money', GOLD]];
  let lx = W - PAD;
  for (const [label, col] of items.slice().reverse()) {
    const tw = label.length * 6.1;
    body += `<text x="${lx}" y="58" text-anchor="end" font-family="${sans}" font-size="11" fill="${MUT}">${esc(label)}</text>`;
    body += `<circle cx="${lx - tw - 10}" cy="54" r="4" fill="${col}"/>`;
    lx -= tw + 34;
  }
}

// ------------------------------------------------------------------ browser
y = 110;
body += zoneHeader(PAD, y + 12, '1 · browser', 'phone first · plain es modules bundled to one file · three.js 0.187');
const cw4 = (W - PAD * 2 - INNER * 2 - GAP * 3) / 4;
const clientCards = [
  {
    title: 'page shell', accent: DUSK, lines: [
      'index.html — the skeleton app.js binds to',
      'style.css — phone layout, dock, sheets',
      'woff2 fonts, favicon, manifest',
      '',
      'server injects per tree:',
      '`og:title · og:description · og:image`',
      '`window.__BOOT__` = tree, me, sponsors',
    ],
  },
  {
    title: 'app.js — controller', accent: ACC, lines: [
      'routes: / home · /:tree · /sponsor',
      'join, leave, top row, remove, ban',
      '`fetch /api/*` with key headers',
      'poll 4.5s — 2.5s on big trees — off when hidden',
      '`localStorage` x-tree-key, x-oomf-key, @',
      'share link carries owner key in the #fragment',
    ],
  },
  {
    title: 'three.js scene', accent: ACC, lines: [
      'scalloped skirt boughs, lights, snow, sky, star',
      'faces outside boughs, backing ring, 256 per page',
      'fixed 5-slot gold crown, single hero face',
      'drag spins; |spin| < 0.9 eases back to the front',
      '|spin| > 8.5 detaches → fly → land → hop back',
      'presents: 1 big + 2 small; tap = raycast → card',
      'keyboard + reduced motion respected',
    ],
  },
  {
    title: 'faces + export', accent: DUSK, lines: [
      'atlas 2048² canvas, 128px cells, 16 × 16 grid',
      'quad 1.45×; shader: crop, rim, gold on top row',
      'dark green backing ring to 1.24× (bronze on top)',
      '`GET /face/:handle` → cell; 404 → letter tile',
      '`renderAt` 1080×1920 and 1080×1080 → sharp still',
      'MediaRecorder 6–8s → mp4 / webm, picture fallback',
      '`navigator.share` with a file, else download',
    ],
  },
];
let clientXs = clientCards.map((_, i) => PAD + INNER + i * (cw4 + GAP));
let clientRow = row(clientXs, y + 44, cw4, clientCards);
body += clientRow.svg;
body += `<rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${(clientRow.h + 68).toFixed(0)}" rx="18" fill="none" stroke="${LINE}" stroke-dasharray="5 5"/>`;

// ------------------------------------------------------------------ wire
y += clientRow.h + 68 + 34;
body += `<text x="${PAD}" y="${y - 10}" font-family="${sans}" font-size="11" font-weight="700" letter-spacing="1.6" fill="${SOFT}">2 · HTTPS</text>`;
body += `<text x="${PAD + 96}" y="${y - 10}" font-family="${sans}" font-size="11.5" fill="${MUT}">every request the page makes — the only way in</text>`;
const bandH = 96;
body += `<rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${bandH}" rx="14" fill="#fffdf7" stroke="${LINE}"/>`;

// arrows
const ax = PAD + 54;
body += `<line x1="${ax}" y1="${y + 16}" x2="${ax}" y2="${y + bandH - 14}" stroke="${DUSK}" stroke-width="2" marker-end="url(#down)"/>`;
body += `<line x1="${W - ax}" y1="${y + bandH - 14}" x2="${W - ax}" y2="${y + 16}" stroke="${ACC}" stroke-width="2" marker-end="url(#up)"/>`;
body += `<text x="${ax + 12}" y="${y + 46}" font-family="${sans}" font-size="11" font-weight="700" fill="${DUSK}">requests</text>`;
body += `<text x="${ax + 12}" y="${y + 62}" font-family="${mono}" font-size="10" fill="${MUT}">html · json · png</text>`;
body += `<text x="${W - ax - 12}" y="${y + 46}" text-anchor="end" font-family="${sans}" font-size="11" font-weight="700" fill="${ACC}">responses</text>`;
body += `<text x="${W - ax - 12}" y="${y + 62}" text-anchor="end" font-family="${mono}" font-size="10" fill="${MUT}">faces · cards · counts</text>`;

const chips = [
  'GET /', 'GET /:tree', 'POST /api/trees', 'GET /api/trees/:id',
  'POST /api/trees/:id/oomfs', 'DELETE /api/trees/:id/oomfs/:id',
  'PUT /api/trees/:id/top', 'PATCH /api/trees/:id',
  'GET /face/:handle', 'GET /card/:id.png', 'GET /api/handles/:h',
  'GET /api/sponsors', 'POST /api/sponsors/:spot/open|visit',
  'GET /api/stats', 'GET /sponsor-logo/:file', 'GET /healthz',
];
let cx = ax + 130, cy = y + 30, rowW = W - PAD - 130 - (ax + 130);
for (const chip of chips) {
  const w = chip.length * 5.9 + 18;
  if (cx + w > ax + 130 + rowW) { cx = ax + 130; cy += 30; }
  body += `<rect x="${cx.toFixed(0)}" y="${cy - 13}" width="${w.toFixed(0)}" height="20" rx="6" fill="#f2eee4" stroke="#e6dfd0"/>`;
  body += `<text x="${(cx + 9).toFixed(0)}" y="${cy + 1}" font-family="${mono}" font-size="10" fill="${MUT}">${esc(chip)}</text>`;
  cx += w + 6;
}
body += `<text x="${W - PAD - 16}" y="${y + bandH - 8}" text-anchor="end" font-family="${sans}" font-size="10" fill="${SOFT}">tls terminated by the host · TRUST_PROXY=1</text>`;

// ------------------------------------------------------------------ server
y += bandH + 28;
body += zoneHeader(PAD, y + 12, '3 · server', 'node 22.13+ · built-in node:sqlite · resvg for cards · single instance by design');
const serverCards = [
  {
    title: 'http + static', accent: ACC, lines: [
      'one node http server, no framework',
      'static: gzip + etag, csp, nosniff',
      'prod caches files, dev re-reads them',
      'html: og meta + boot json per tree',
      '`/healthz` for the host check',
    ],
  },
  {
    title: 'tree api', accent: ACC, lines: [
      'make tree — owner auto-added, optional friend',
      'join — case-insensitive dupe check, cap 300',
      'remove self · owner remove · owner ban',
      'top row ≤ 5, owner only, ordered',
      'keys hashed sha-256, constant-time compare',
      'every handle validated, escaped on the way out',
      'rate limit per ip + action, in-memory buckets',
    ],
  },
  {
    title: 'media', accent: DUSK, lines: [
      '`/card/:id.png` svg → resvg → 1200×630',
      'cached in memory, key = tree + count + top',
      '`/face/:handle` db blob, else fetch once',
      'inflight dedupe, retry after 10 min',
      '`/sponsor-logo/:file` disk, path checked',
    ],
  },
  {
    title: 'sponsors + stats', accent: GOLD, lines: [
      'sponsors.json: spot, dates, logo, link, colour',
      'auto-expire outside the date window',
      '`events(kind, subject, day, n)` — totals only',
      '/sponsor hides numbers under thresholds',
      'coffee, price, contact hidden until set',
    ],
  },
];
const serverXs = serverCards.map((_, i) => PAD + INNER + i * (cw4 + GAP));
const serverRow = row(serverXs, y + 44, cw4, serverCards);
body += serverRow.svg;
body += `<rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${(serverRow.h + 68).toFixed(0)}" rx="18" fill="none" stroke="${LINE}" stroke-dasharray="5 5"/>`;

// ------------------------------------------------------------------ storage
y += serverRow.h + 68 + 18;
const cw2 = cw4 * 2 + GAP;
const cw1 = cw4;
const store = [
  {
    w: cw2, title: 'sqlite', sub: '/data/trees.db — one file, wal mode', accent: ACC, lines: [
      '`trees(id, handle, look, key, made)`',
      '`oomfs(id, tree, handle, key, blocked, top, made)`  unique(tree, handle)',
      '`faces(handle, img, type, got)` — avatar bytes, cached forever',
      '`events(kind, subject, day, n)` — sponsor clicks, per day',
      '',
      'keys stored only as sha-256 digests, never the raw key',
    ],
  },
  { w: cw1, title: 'sponsor files', sub: '/data/sponsors.json + logos', accent: GOLD, lines: ['edited on the server, never in the repo', 'bad rows rejected on read, https links only'] },
  { w: cw1, title: 'volume', sub: 'mounted at /data', accent: DUSK, lines: ['survives redeploys, one instance only', 'backup = copy the db file'] },
];
let sx = PAD + INNER;
const storeH = Math.max(...store.map(c => measure(c, c.w)));
for (const c of store) {
  body += card(sx, y + 44, c.w, c, storeH).svg;
  sx += c.w + GAP;
}
body += zoneHeader(PAD, y + 12, '4 · storage', 'read and written by the tree api and the media routes — nothing else touches it');
body += `<rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${(storeH + 68).toFixed(0)}" rx="18" fill="none" stroke="${LINE}" stroke-dasharray="5 5"/>`;

// ------------------------------------------------------------------ outside
y += storeH + 68 + 18;
body += zoneHeader(PAD, y + 12, '5 · outside', 'the only outbound calls the app makes — every one of them is cached after the first hit');
const outCards = [
  { title: 'x avatars', accent: DUSK, lines: ['api.vxtwitter.com → api.fxtwitter.com → unavatar.io', 'first image that comes back is stored in faces', 'no api keys, nothing to rotate', 'down? letter tile now, retry in 10 min'] },
  { title: 'link previews', accent: ACC, lines: ['whatsapp, x, imessage, telegram fetch /card/:id.png', 'the card is a plain url with no auth', 'never put a bot challenge in front of it', 'cache-busted with ?n=count&t=top'] },
  { title: 'sponsor links', accent: GOLD, lines: ['logo files live next to sponsors.json', 'clicks counted as daily totals, no trackers', 'https only, new tab, rel=sponsored noopener'] },
];
const outXs = outCards.map((_, i) => PAD + INNER + i * (cw4 + GAP));
const outRow = row(outXs, y + 44, cw4, outCards);
body += outRow.svg;
body += `<rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${(outRow.h + 68).toFixed(0)}" rx="18" fill="none" stroke="${LINE}" stroke-dasharray="5 5"/>`;

y += outRow.h + 68 + 18;

// ------------------------------------------------------------------ runtime
body += zoneHeader(PAD, y + 12, '6 · runtime', 'one container, one disk, one instance — scale up, never out');
const topo = [
  { title: 'browser · crawler', sub: 'https://yourdomain.com', accent: DUSK, lines: ['the only way in', 'html · json · png', 'crawlers hit /card/:id.png with no auth'] },
  { title: 'host', sub: 'tls · proxy', accent: ACC, lines: ['terminates https', 'x-forwarded-proto / -for trusted', 'only when TRUST_PROXY=1'] },
  { title: 'container :3000', sub: 'node server.js', accent: ACC, lines: ['single instance, always', 'sqlite + caches live in-process', '/healthz for the host check'] },
  { title: '/data volume', sub: 'mounted at /data', accent: DUSK, lines: ['trees.db + trees.db-wal', 'sponsors.json + logos', 'the whole state — copy it to back up'] },
];
{
  const g = 52;
  const tw = (W - PAD * 2 - INNER * 2 - g * 3) / 4;
  const tx0 = PAD + INNER;
  const th = 132;
  const ty = y + 48;
  let ts = '';
  topo.forEach((b, i) => {
    const bx = tx0 + i * (tw + g);
    ts += topoBox(bx, ty, tw, th, b);
    if (i < topo.length - 1) {
      const ay = ty + th / 2 - 8;
      ts += `<line x1="${bx + tw + 8}" y1="${ay}" x2="${bx + tw + g - 10}" y2="${ay}" stroke="${ACC}" stroke-width="2" marker-end="url(#gUp)"/>`;
      ts += `<text x="${bx + tw + g / 2}" y="${ay - 8}" text-anchor="middle" font-family="${mono}" font-size="9.5" fill="${SOFT}">${i === 0 ? 'https' : i === 1 ? 'proxy' : 'mount'}</text>`;
    }
  });
  const border = `<rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${(th + 96).toFixed(0)}" rx="18" fill="none" stroke="${LINE}" stroke-dasharray="5 5"/>`;
  const caption = `<text x="${PAD + INNER}" y="${ty + th + 26}" font-family="${sans}" font-size="11" fill="${MUT}">outbound: avatar lookups only (section 5). nothing else leaves the box. the card url must stay public and unchallenged or link previews go blank.</text>`;
  body += border + ts + caption;

  y += th + 96 + 18;
  const envCards = [
    {
      title: 'single instance', accent: ACC, lines: [
        'sqlite on a local disk and caches in process memory.',
        'a second container would fork the data, so there is never one.',
        'busy day? bigger box, same image.',
      ],
    },
    {
      title: 'backup + restore', accent: DUSK, lines: [
        'copy trees.db together with trees.db-wal off the volume.',
        'that file is the entire state: trees, members, keys, faces, counts.',
        'restore = drop the copy back in, restart. test it once before launch.',
      ],
    },
    {
      title: 'env', accent: GOLD, lines: [
        '`PORT · DB_PATH · SPONSORS_PATH · PUBLIC_URL`',
        '`TRUST_PROXY · NODE_ENV · COFFEE_URL`',
        '`SPONSOR_PRICE · SPONSOR_CONTACT` — empty means hidden',
      ],
    },
  ];
  const envXs = envCards.map((_, i) => PAD + INNER + i * ((W - PAD * 2 - INNER * 2 - GAP * 2) / 3 + GAP));
  const ew = (W - PAD * 2 - INNER * 2 - GAP * 2) / 3;
  const envRow = row(envXs, y, ew, envCards);
  body += envRow.svg;
  y += envRow.h + 44;
}

// ------------------------------------------------------------------ flows
body += zoneHeader(PAD, y, '7 · flows', 'join is 8 steps; everyone else sees it on their next poll');
y += 22;
body += `<text x="${PAD}" y="${y + 4}" font-family="${sans}" font-size="11" font-weight="700" letter-spacing="1.4" fill="${ACC}">JOIN — ONE PERSON TAPS "GET ON MY TREE"</text>`;
y += 14;
const joinSteps = [
  { who: 'browser', what: 'user types @handle and taps once' },
  { who: 'browser', what: 'POST /api/trees/:id/oomfs with json body' },
  { who: 'server', what: 'validate handle · check blocked · nocase dupe · rows below 300' },
  { who: 'server', what: 'insert member with a fresh 18-char key; oomfs row keeps only its sha-256' },
  { who: 'server', what: '201 { key, tree, trees } — trees says how many trees that handle is on' },
  { who: 'browser', what: 'store key in localStorage · boot a 128px cell · GET /face/:handle' },
  { who: 'server', what: 'face in db? no → fetch vx → fx → unavatar → store the bytes once in faces' },
  { who: 'scene', what: 'ornament created in dropping, falls from above onto its home slot' },
];
let jr = steps(PAD + INNER, y, W - PAD * 2 - INNER * 2, joinSteps, ACC);
body += jr.svg;
y += jr.h + 22;
body += `<text x="${PAD + INNER}" y="${y + 8}" font-family="${sans}" font-size="11.5" fill="${MUT}">everyone else: their poll (every 4.5s, 2.5s on big trees) returns an unseen id → setMembers(..., { dropKeys }) → that one face drops in from above. nobody reloads.</text>`;
y += 36;
body += `<text x="${PAD}" y="${y + 2}" font-family="${sans}" font-size="11" font-weight="700" letter-spacing="1.4" fill="${DUSK}">CARD FETCH — A CRAWLER PREVIEWS A SHARED LINK</text>`;
y += 14;
const cardSteps = [
  { who: 'crawler', what: 'GET /:tree' },
  { who: 'server', what: 'inject og:image = /card/:id.png?n=count&t=top ids into the html' },
  { who: 'crawler', what: 'GET /card/:id.png?n=&t= — plain url, public, no auth' },
  { who: 'server', what: 'memory hit? else faces → svg → resvg → 1200×630 png, cached under tree:count:top' },
];
let cr = steps(PAD + INNER, y, W - PAD * 2 - INNER * 2, cardSteps, DUSK);
body += cr.svg;
y += cr.h + 22;
body += `<text x="${PAD + INNER}" y="${y + 8}" font-family="${sans}" font-size="11.5" fill="${MUT}">the count in the query is the cache-buster: the tree fills → the url changes → crawlers refetch → the preview is never stale.</text>`;
y += 40;

// ------------------------------------------------------------------ states
body += zoneHeader(PAD, y + 6, '8 · ornament states', 'the client-side feel of the tree — five states, one fuse each');
y += 22;
{
  const ox = PAD + INNER;
  const oy = y + 30;
  // panel geometry (local coords)
  const panelH = 246;
  const bw = 156, bh = 46;
  const nodes = [
    { id: 'dropping', x: 0, y: 0, accent: DUSK, sub: 'a new join' },
    { id: 'attached', x: 0, y: 84, accent: ACC, sub: 'spring to home' },
    { id: 'flying', x: 344, y: 84, accent: DUSK, sub: 'ballistic + slerp' },
    { id: 'grounded', x: 688, y: 84, accent: GOLD, sub: 'face-up in snow' },
    { id: 'returning', x: 1032, y: 84, accent: ACC, sub: 'bezier hop back' },
  ];
  let s = '';
  for (const n of nodes) {
    const nx = ox + n.x, ny = oy + n.y;
    s += `<rect x="${nx}" y="${ny}" width="${bw}" height="${bh}" rx="10" fill="${CARD}" stroke="${n.accent}" stroke-width="1.4"/>`;
    s += `<text x="${nx + 14}" y="${ny + 21}" font-family="${mono}" font-size="12" font-weight="700" fill="${INK}">${n.id}</text>`;
    s += `<text x="${nx + 14}" y="${ny + 36}" font-family="${sans}" font-size="10.3" fill="${MUT}">${n.sub}</text>`;
  }
  const line = (x1, y1, x2, y2, col, marker) => `<line x1="${ox + x1}" y1="${oy + y1}" x2="${ox + x2}" y2="${oy + y2}" stroke="${col}" stroke-width="1.8" marker-end="url(#${marker})"/>`;
  const label = (x, y, txt, anchor = 'start', col = MUT) => `<text x="${ox + x}" y="${oy + y}" text-anchor="${anchor}" font-family="${sans}" font-size="10.3" fill="${col}">${esc(txt)}</text>`;
  // dropping → attached
  s += line(78, 48, 78, 80, ACC, 'up');
  s += label(90, 69, 'lands on its slot');
  // attached → flying
  s += line(160, 107, 338, 107, DUSK, 'down');
  s += label(249, 94, '|spin| > 8.5', 'middle');
  s += label(249, 123, 'and hot > fuse', 'middle');
  // flying → grounded
  s += line(504, 107, 682, 107, GOLD, 'gArrow');
  s += label(593, 94, 'hits snow', 'middle');
  s += label(593, 123, 'bounces to rest', 'middle');
  // grounded → returning
  s += line(848, 107, 1026, 107, ACC, 'up');
  s += label(937, 94, 'calm for', 'middle');
  s += label(937, 123, '0.45–0.95s', 'middle');
  // returning → attached (bus along the bottom)
  const busY = 190;
  s += `<path d="M ${ox + 1110} ${oy + 131} L ${ox + 1110} ${oy + busY} L ${ox + 78} ${oy + busY} L ${ox + 78} ${oy + 133}" fill="none" stroke="${ACC}" stroke-width="1.8" marker-end="url(#up)"/>`;
  s += `<rect x="${ox + 470}" y="${oy + busY - 10}" width="256" height="20" rx="10" fill="${PAPER}"/>`;
  s += label(598, busY + 4, 'calm → hops back → attached', 'middle', INK);
  // where a new face comes from
  s += label(2, -8, 'JOIN', 'start', SOFT);
  s += `<rect x="${PAD}" y="${y}" width="${W - PAD * 2}" height="${panelH}" rx="18" fill="none" stroke="${LINE}" stroke-dasharray="5 5"/>`;
  body += s;
  y += panelH + 24;
  body += `<text x="${PAD + INNER}" y="${y}" font-family="${sans}" font-size="11.5" fill="${MUT}">the fuse: every ornament has its own hot threshold, so a hard swipe peels them off one by one down the tree instead of all at once. a normal drag never crosses 8.5.</text>`;
  y += 44;
}

// ------------------------------------------------------------------ limits
body += zoneHeader(PAD, y, '9 · limits and numbers', 'every constant that shapes behaviour, in one place');
y += 16;
const limitRows = [
  ['faces per tree', '`300`', 'keeps the atlas at two pages and the layout readable'],
  ['face size', '`0.5 + 1.95/√(n+6)`, extra taper past 100`', 'past 100 faces shrinks 0.00072 per face so discs still clear at 300 (0.620 → 0.467)'],
  ['top row', '`5`', 'fixed gold crown on the front; one face is a hero, five share it'],
  ['crown', '`5 slots · half-width 1.4 · chord 0.7`', 'even in screen-x on the shoulder; rank 1 goes centre, then outward; top size capped by the chord'],
  ['settle', '`|spin| < 0.9 → nearest full turn`', 'eases front to camera at rest; idle sway only after it settles'],
  ['face backing', '`ring to 1.24× radius`', 'dark green (bronze on top row) so faces read as tokens over needles'],
  ['tier overlap', '`tierH = step × 1.42`', 'each scalloped skirt tucks under the tier above'],
  ['presents', '`1 big + 2 small`', 'fixed sponsor spots; solid to flying ornaments'],
  ['atlas', '`2048² · 128px cells · 16×16 · 256/page`', 'one texture per page, instanced draw; 300 faces fit in two pages'],
  ['poll', '`4.5s · 2.5s above 220 faces`', 'live joins without sse; skipped while the tab is hidden'],
  ['detach', '`|spin| > 8.5`', 'a normal drag maxes out lower, so it never fires by accident'],
  ['hard swipe', '`kick 21`', 'always past the threshold, always a full tear-off'],
  ['spin friction', '`e^(-1.22·dt)`', 'about two seconds of coast — feels weighted'],
  ['drag kick', '`+7.6`', 'spin with momentum, no detach'],
  ['return delay', '`0.45–0.95s · +0.18 for top row`', 'no synchronised snapping back'],
  ['tree tiers', '`5 / 30 / 150`', 'lights and branch density step up'],
  ['og card', '`1200×630 · summary_large_image`', 'x, whatsapp and imessage previews'],
  ['stills', '`1080×1920 · 1080×1080`', 'sharp in both shapes, drawn before recording so the share keeps the tap'],
  ['video', '`6–8s target, 7s render`', 'mp4 if the browser allows, else webm → picture fallback'],
  ['avatar retry', '`10 min`', 'a handle that will not resolve is not hammered'],
  ['missing face cache', '`300s on a 404`', 'cached, but not forever'],
  ['card cache', '`memory · key tree:count:top`', 'dropped on join, remove, top change and look change'],
  ['inflight dedupe', '`per handle · cleared above 500`', 'fifty simultaneous joins cost one fetch'],
  ['rate limits per hour per ip', '`tree 8 · join 40 · face 60 · top 120 · handle 120 · stats 120 · sponsor 120`', 'per action, not per site'],
  ['keys', '`18 chars · sha-256 at rest`', 'constant-time compare, never logged, owner key lives in the #fragment'],
  ['sponsor stats gate', '`20 trees · 100 joins · 25 visits`', 'numbers stay hidden until they mean something'],
];
const lt = table(PAD, y, W - PAD * 2, [
  { w: 270, label: 'thing' },
  { w: 340, label: 'value' },
  { w: W - PAD * 2 - 610, label: 'why' },
], limitRows);
body += lt.svg;
y += lt.h + 44;

// ------------------------------------------------------------------ degradation
body += zoneHeader(PAD, y, '10 · what breaks, and what you see instead', 'each failure has a visible, working fallback — except the last one');
y += 16;
const fallbacks = [
  { title: 'avatar lookup fails', accent: DUSK, lines: ['coloured letter tile with the initial — the tree still fills'] },
  { title: 'no webgl', accent: DUSK, lines: ['static tree picture — joining, sharing and the @ box still work'] },
  { title: 'no MediaRecorder', accent: DUSK, lines: ['picture only, in both shapes'] },
  { title: 'no navigator.share', accent: DUSK, lines: ['falls back to a download link'] },
  { title: 'tab hidden', accent: ACC, lines: ['rAF paused and the poll skipped — no background work'] },
  { title: 'reduced motion', accent: ACC, lines: ['sway and idle spin off — everything stays clickable'] },
  { title: 'tree is full', accent: ACC, lines: ['"this tree is full" — joins stop at 300'] },
  { title: 'banned handle', accent: ACC, lines: ['"can\'t add that one to this tree"'] },
  { title: 'rate limited', accent: ACC, lines: ['"slow down a sec. try again later."'] },
  { title: 'sponsor slot empty', accent: GOLD, lines: ['plain present with a "your logo here" tag → sponsor page'] },
  { title: 'sponsor past its dates', accent: GOLD, lines: ['the spot quietly becomes the empty present'] },
  { title: 'crawler blocked by a bot challenge', accent: GOLD, lines: ['blank link preview — the one failure that cannot be fixed in code'] },
];
{
  const fw = (W - PAD * 2 - INNER * 2 - GAP * 3) / 4;
  let fy = y;
  for (let r = 0; r < 3; r++) {
    const slice = fallbacks.slice(r * 4, r * 4 + 4);
    const xs = slice.map((_, i) => PAD + INNER + i * (fw + GAP));
    const rr = row(xs, fy, fw, slice);
    body += rr.svg;
    fy += rr.h + GAP;
  }
  y = fy - GAP + 44;
}

// ------------------------------------------------------------------ footer note
body += `<text x="${PAD}" y="${y}" font-family="${sans}" font-size="11.5" fill="${MUT}">a join = one row + one avatar fetch, cached forever after that. a poll is ~3kb. every tree caps at 300 faces, so the box stays small.</text>`;
body += `<text x="${PAD}" y="${y + 18}" font-family="${sans}" font-size="11.5" fill="${SOFT}">oomfmas · docs/architecture.html · generated by scripts/diagram.mjs · the same content as text lives in docs/architecture.md</text>`;
y += 56;

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${y}" viewBox="0 0 ${W} ${y}" font-family="${sans}">
<defs>
  <marker id="down" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${DUSK}"/></marker>
  <marker id="up" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${ACC}"/></marker>
  <marker id="gUp" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${ACC}"/></marker>
  <marker id="gArrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${SOFT}"/></marker>
</defs>
<rect width="${W}" height="${y}" fill="${PAPER}"/>
${body}
</svg>`;

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>oomfmas — system design</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  html,body{margin:0;background:${PAPER};}
  body{padding:18px;}
  svg{width:100%;height:auto;display:block;max-width:${W}px;margin:0 auto;}
  @media print{body{padding:0}svg{max-width:none}}
</style></head>
<body>${svg}</body></html>`;

mkdirSync('docs', { recursive: true });
writeFileSync('docs/architecture.html', html);
writeFileSync('docs/architecture.svg', svg);
console.log('wrote docs/architecture.html and docs/architecture.svg', W + 'x' + y);
