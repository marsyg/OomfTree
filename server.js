import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { cleanLook, DEFAULT_LOOK, tiersFor, MAX_ON_TREE, MAX_TOP } from './looks.js';
import { renderCard } from './card.js';

const JSON_T = 'application/json';
const here = p => new URL(p, import.meta.url);
const id = n => randomBytes(n).toString('base64url');
const hash = s => createHash('sha256').update(String(s)).digest();
const keyOk = (given, stored) => {
  if (typeof given !== 'string' || !given || !stored) return false;
  try { return timingSafeEqual(hash(given), Buffer.from(stored)); } catch { return false; }
};
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);

export function parseHandle(v) {
  const m = String(v ?? '').trim().match(/^(?:https?:\/\/)?(?:(?:www\.|mobile\.)?(?:x|twitter)\.com\/)?@?([A-Za-z0-9_]{1,15})\/?(?:\?.*)?$/);
  return m ? m[1] : null;
}

// X has no free picture API, so try public mirrors in order. Each face is fetched once, then kept.
export async function lookupFace(handle) {
  const get = (u, ms = 6000) => fetch(u, {
    signal: AbortSignal.timeout(ms),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; oomfmas/1.0)', accept: 'application/json,image/*' },
  });
  const image = async u => {
    const r = await get(u), type = (r.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!r.ok || !/^image\/(jpeg|jpg|png|webp|gif)$/.test(type)) return null;
    const img = Buffer.from(await r.arrayBuffer());
    if (!img.length || img.length > 900_000) return null;
    return { img, type: type === 'image/jpg' ? 'image/jpeg' : type };
  };
  const twimg = u => {
    if (typeof u !== 'string' || !/^https:\/\/(pbs|abs)\.twimg\.com\//.test(u)) return null;
    return image(u.replace(/_(normal|bigger|mini|200x200|400x400)\.(jpg|jpeg|png|webp)/i, '_400x400.$2'));
  };
  const sources = [
    async () => {
      const j = await (await get(`https://api.vxtwitter.com/${encodeURIComponent(handle)}`)).json();
      return twimg(j.profile_image_url || j.user?.profile_image_url);
    },
    async () => {
      const j = await (await get(`https://api.fxtwitter.com/${encodeURIComponent(handle)}`)).json();
      return twimg(j.user?.avatar_url || j.user?.profile_image_url);
    },
    async () => image(`https://unavatar.io/x/${encodeURIComponent(handle)}?fallback=false`),
  ];
  for (const src of sources) {
    try { const f = await src(); if (f) return f; } catch { /* try the next mirror */ }
  }
  return null;
}

// ---------------------------------------------------------------- sponsors

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const LOGO_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,80}\.(png|jpe?g|webp|svg)$/i;
const COLOUR_RE = /^#[0-9a-f]{6}$/i;

export function validSponsor(s) {
  if (!s || typeof s !== 'object') return null;
  const name = String(s.name ?? '').trim().slice(0, 60);
  const line = String(s.line ?? '').trim().slice(0, 90);
  const logo = String(s.logo ?? '').trim();
  const link = String(s.link ?? '').trim();
  const spot = Number(s.spot);
  const start = String(s.start ?? '').trim(), end = String(s.end ?? '').trim();
  if (!name || !LOGO_RE.test(logo) || basename(logo) !== logo) return null;
  if (!COLOUR_RE.test(String(s.colour ?? s.color ?? ''))) return null;
  if (![1, 2, 3].includes(spot)) return null;
  if (!DATE_RE.test(start) || !DATE_RE.test(end) || end < start) return null;
  let u;
  try { u = new URL(link); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  return {
    id: `${spot}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'sponsor'}`,
    name, line, logo, link: u.href, spot,
    colour: String(s.colour ?? s.color).toLowerCase(),
    start, end,
  };
}

export function normalizeSponsors(raw) {
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.sponsors) ? raw.sponsors : [];
  const seen = new Set(), out = [];
  for (const item of arr) {
    const s = validSponsor(item);
    if (!s || seen.has(s.spot)) continue;
    seen.add(s.spot); out.push(s);
  }
  return out.sort((a, b) => a.spot - b.spot);
}

export function sponsorActive(s, nowMs) {
  const day = isoDay(nowMs);
  return day >= s.start && day <= s.end;
}

// ---------------------------------------------------------------- app

export function createApp({
  dbPath = process.env.DB_PATH || 'data/trees.db',
  lookup = lookupFace,
  now = Date.now,
  trustProxy = process.env.TRUST_PROXY === '1',
  publicUrl = process.env.PUBLIC_URL,
  sponsorsPath = process.env.SPONSORS_PATH || 'sponsors.json',
  limits = {},
  faceRetryMs = 10 * 60_000,
  statsMin = { trees: 20, joins: 100, visits: 25 },
  coffeeUrl = process.env.COFFEE_URL || '',
  sponsorPrice = process.env.SPONSOR_PRICE || '',
  sponsorContact = process.env.SPONSOR_CONTACT || '',
} = {}) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA foreign_keys=ON;
    CREATE TABLE IF NOT EXISTS trees(
      id TEXT PRIMARY KEY, handle TEXT NOT NULL, look TEXT NOT NULL, key BLOB NOT NULL, made INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS oomfs(
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tree TEXT NOT NULL REFERENCES trees(id) ON DELETE CASCADE,
      handle TEXT NOT NULL COLLATE NOCASE,
      key BLOB NOT NULL, blocked INTEGER NOT NULL DEFAULT 0,
      top INTEGER NOT NULL DEFAULT 0, made INTEGER NOT NULL,
      UNIQUE(tree, handle));
    CREATE INDEX IF NOT EXISTS oomfs_tree ON oomfs(tree, blocked, id);
    CREATE INDEX IF NOT EXISTS oomfs_handle ON oomfs(handle, blocked);
    CREATE INDEX IF NOT EXISTS oomfs_top ON oomfs(tree, top);
    CREATE TABLE IF NOT EXISTS faces(handle TEXT PRIMARY KEY COLLATE NOCASE, img BLOB, type TEXT, got INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS events(
      kind TEXT NOT NULL, subject TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(kind, subject, day));`);

  const q = s => db.prepare(s);
  const getTree = q('SELECT * FROM trees WHERE id=?');
  const getOomfs = q('SELECT id,handle,key,top,made FROM oomfs WHERE tree=? AND blocked=0 ORDER BY id');
  const getOomf = q('SELECT * FROM oomfs WHERE tree=? AND handle=?');
  const getOomfById = q('SELECT * FROM oomfs WHERE id=? AND tree=?');
  const getFace = q('SELECT * FROM faces WHERE handle=?');
  const putFace = q('INSERT OR REPLACE INTO faces VALUES(?,?,?,?)');
  const addOomf = q('INSERT INTO oomfs(tree,handle,key,blocked,top,made) VALUES(?,?,?,0,?,?)');
  const countHandle = q('SELECT COUNT(*) AS n FROM oomfs WHERE handle=? AND blocked=0');
  const countTrees = q('SELECT COUNT(*) AS n FROM trees');
  const countJoins = q('SELECT COUNT(*) AS n FROM oomfs WHERE blocked=0');
  const sumEvents = q("SELECT COALESCE(SUM(n),0) AS n FROM events WHERE kind=?");

  const hits = new Map(), cards = new Map(), pending = new Map();
  const sweep = setInterval(() => {
    const t = now();
    for (const [k, v] of hits) if (v.until < t) hits.delete(k);
    if (pending.size > 500) pending.clear();
  }, 60_000);
  sweep.unref();

  const max = { tree: 8, join: 40, face: 60, handle: 120, stats: 120, sponsor: 120, ...limits };
  const limit = (ip, what, n = max[what] ?? 60, windowMs = 3600_000) => {
    const k = what + ':' + ip, h = hits.get(k), t = now();
    if (!h || h.until < t) { hits.set(k, { n: 1, until: t + windowMs }); return; }
    if (++h.n > n) throw { status: 429, msg: 'slow down a sec. try again later.' };
  };

  async function face(handle) {
    const f = getFace.get(handle);
    if (f && (f.img || now() - f.got < faceRetryMs)) return f;
    const k = handle.toLowerCase();
    if (!pending.has(k)) {
      pending.set(k, (async () => {
        const r = await lookup(handle).catch(() => null);
        putFace.run(handle, r?.img ?? null, r?.type ?? null, now());
        return getFace.get(handle);
      })().finally(() => pending.delete(k)));
    }
    return pending.get(k);
  }

  const getSponsors = () => {
    try {
      if (!existsSync(sponsorsPath)) return [];
      return normalizeSponsors(JSON.parse(readFileSync(sponsorsPath, 'utf8')));
    } catch (e) {
      console.error('sponsors.json:', e.message);
      return [];
    }
  };
  const activeSponsors = () => getSponsors().filter(s => sponsorActive(s, now()));

  const view = (t, key, oomfKey) => {
    const owner = keyOk(key, t.key);
    const rows = getOomfs.all(t.id);
    let mine = oomfKey ? rows.find(o => keyOk(oomfKey, o.key)) : null;
    // The owner is on their own tree after making it; mark that row so the page knows.
    if (!mine && owner) mine = rows.find(o => o.handle.toLowerCase() === t.handle.toLowerCase()) || null;
    return {
      id: t.id, handle: t.handle, look: JSON.parse(t.look), made: t.made,
      owner, count: rows.length, tier: tiersFor(rows.length), max: MAX_ON_TREE,
      full: rows.length >= MAX_ON_TREE,
      me: mine ? { id: mine.id, handle: mine.handle } : null,
      oomfs: rows.map(o => ({ id: o.id, handle: o.handle, top: o.top, made: o.made })),
    };
  };
  const needTree = v => {
    const t = getTree.get(String(v || ''));
    if (!t) throw { status: 404, msg: "that tree doesn't exist" };
    return t;
  };
  const needHandle = v => {
    const h = parseHandle(v);
    if (!h) throw { status: 400, msg: "that's not an x username" };
    return h;
  };
  const addMember = (tid, handle, top = 0) => {
    const k = id(18);
    const { lastInsertRowid } = addOomf.run(tid, handle, hash(k), top, now());
    return { id: Number(lastInsertRowid), key: k };
  };

  const index = readFileSync(here('./public/index.html'), 'utf8');
  const dev = process.env.NODE_ENV !== 'production';
  const readIndex = () => (dev ? readFileSync(here('./public/index.html'), 'utf8') : index);
  const files = {};
  for (const [p, type] of [
    ['app.js', 'text/javascript'],
    ['style.css', 'text/css'],
    ['f/BagelFatOne.woff2', 'font/woff2'],
    ['f/Onest.woff2', 'font/woff2'],
    ['favicon.svg', 'image/svg+xml'],
    ['manifest.webmanifest', 'application/manifest+json'],
  ]) {
    const file = here('./public/' + p);
    if (!existsSync(file)) {
      if (['app.js', 'style.css'].includes(p)) throw new Error(`missing public/${p} (run npm run build)`);
      continue;
    }
    const raw = readFileSync(file);
    files['/' + p] = {
      type, raw, gz: gzipSync(raw), tag: `"${hash(raw).toString('hex').slice(0, 16)}"`,
    };
  }

  const coffee = /^https:\/\/[^\s]+$/i.test(coffeeUrl) ? coffeeUrl : '';
  const contact = /^(https:\/\/[^\s]+|mailto:[^\s]+)$/i.test(sponsorContact) ? sponsorContact : '';
  const price = String(sponsorPrice || '').trim().slice(0, 60);

  const page = (origin, t, boot, status = 200) => {
    const n = t ? getOomfs.all(t.id).length : 0;
    const topN = t ? getOomfs.all(t.id).filter(o => o.top).length : 0;
    const look = t ? JSON.parse(t.look) : DEFAULT_LOOK;
    const title = t ? `@${t.handle}'s tree` : boot?.page === 'sponsor' ? 'sponsor a present' : 'oomfmas';
    const description = t
      ? `${n} oomf${n === 1 ? '' : 's'} on it. get on the tree.`
      : boot?.page === 'sponsor'
        ? 'three presents under every tree. your logo on all of them.'
        : 'your oomfs as ornaments. make a tree in one tap. spin it if you dare.';
    const url = origin + (t ? `/${t.id}` : boot?.page === 'sponsor' ? '/sponsor' : '/');
    const img = origin + (t ? `/card/${t.id}.png?n=${n}&t=${topN}` : '/card/home.png?v=2');
    const meta = [
      `<title>${esc(title)}</title>`,
      `<meta name="description" content="${esc(description)}">`,
      `<meta name="theme-color" content="${esc(look.sky === 'day' ? '#a8ddfb' : (look.sky === 'pink' ? '#ffc0d8' : look.sky === 'mint' ? '#95e2cb' : '#26337f'))}">`,
      `<meta property="og:type" content="website">`,
      `<meta property="og:site_name" content="oomfmas">`,
      `<meta property="og:title" content="${esc(title)}">`,
      `<meta property="og:description" content="${esc(description)}">`,
      `<meta property="og:url" content="${esc(url)}">`,
      `<meta property="og:image" content="${esc(img)}">`,
      `<meta property="og:image:width" content="1200">`,
      `<meta property="og:image:height" content="630">`,
      `<meta property="og:image:alt" content="${esc(t ? `@${t.handle}'s tree with ${n} face${n === 1 ? '' : 's'} on it` : 'a christmas tree with faces on it')}">`,
      `<meta name="twitter:card" content="summary_large_image">`,
      `<meta name="twitter:title" content="${esc(title)}">`,
      `<meta name="twitter:description" content="${esc(description)}">`,
      `<meta name="twitter:image" content="${esc(img)}">`,
    ].join('\n    ');
    const data = JSON.stringify(boot || {}).replace(/</g, '\\u003c');
    const html = readIndex()
      .replace('<!--meta-->', meta)
      .replace('<!--boot-->', `<script>window.__BOOT__=${data};</script>`);
    return { html, status };
  };

  const sponsorOut = s => ({
    spot: s.spot, name: s.name, line: s.line, colour: s.colour,
    logo: `/sponsor-logo/${encodeURIComponent(s.logo)}`, link: s.link,
  });

  const server = http.createServer(async (req, res) => {
    const send = (status, body, type = JSON_T, extra = {}) => {
      const isText = /^text|json|javascript|svg|manifest/.test(type);
      res.writeHead(status, {
        'content-type': type + (/^text|json|javascript|manifest/.test(type) ? '; charset=utf-8' : ''),
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'x-frame-options': 'DENY',
        'permissions-policy': 'camera=(), microphone=(), geolocation=()',
        'cross-origin-opener-policy': 'same-origin',
        'content-security-policy': "default-src 'self'; img-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; connect-src 'self'; media-src 'self' blob:; worker-src 'self' blob:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        'cache-control': 'no-store',
        ...extra,
      });
      if (req.method === 'HEAD' || body == null) return res.end();
      if (type === JSON_T) return res.end(JSON.stringify(body));
      return res.end(isText && typeof body === 'string' ? body : body);
    };
    try {
      const origin = (publicUrl || '').replace(/\/$/, '') || (() => {
        const host = /^[\w.:[\]-]+$/.test(req.headers.host || '') ? req.headers.host : 'localhost';
        const proto = trustProxy && req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
        return `${proto}://${host}`;
      })();
      const url = new URL(req.url || '/', 'http://x');
      const parts = url.pathname.split('/').filter(Boolean);
      const fwd = trustProxy && req.headers['x-forwarded-for']?.split(',').pop().trim();
      const ip = fwd || req.socket.remoteAddress || 'unknown';
      const m = req.method || 'GET';
      const key = req.headers['x-tree-key'];
      const oomfKey = req.headers['x-oomf-key'];

      const body = async () => {
        if (!/^application\/json/.test(req.headers['content-type'] || '')) throw { status: 415, msg: 'json only' };
        let s = '';
        for await (const c of req) if ((s += c).length > 4000) throw { status: 413, msg: 'too long' };
        try { const j = JSON.parse(s); if (j && typeof j === 'object' && !Array.isArray(j)) return j; } catch { /* fall through */ }
        throw { status: 400, msg: 'bad json' };
      };

      if (parts[0] === 'api') {
        if (parts[1] === 'trees') {
          if (!parts[2] && m === 'POST') {
            limit(ip, 'tree');
            const b = await body(), handle = needHandle(b.handle), k = id(18);
            const tid = `${handle.toLowerCase()}-${randomBytes(4).toString('hex')}`;
            const look = JSON.stringify(cleanLook(b.look));
            db.exec('BEGIN');
            try {
              q('INSERT INTO trees(id,handle,look,key,made) VALUES(?,?,?,?,?)').run(tid, handle, look, hash(k), now());
              addMember(tid, handle);
              // Arriving from a friend's tree: they start out on yours.
              const from = b.from ? getTree.get(String(b.from)) : null;
              if (from && from.handle.toLowerCase() !== handle.toLowerCase()) {
                addMember(tid, from.handle);
              }
              db.exec('COMMIT');
            } catch (e) {
              try { db.exec('ROLLBACK'); } catch {}
              throw e;
            }
            face(handle).catch(() => {});
            const t = getTree.get(tid);
            return send(201, { key: k, tree: view(t, k, null) });
          }
          const t = needTree(parts[2]);
          if (!parts[3] && m === 'GET') {
            limit(ip, 'view', 600);
            return send(200, view(t, key, oomfKey));
          }
          if (!parts[3] && m === 'PATCH') {
            if (!keyOk(key, t.key)) throw { status: 403, msg: 'not your tree' };
            limit(ip, 'look', 120);
            const b = await body();
            q('UPDATE trees SET look=? WHERE id=?').run(JSON.stringify(cleanLook(b.look)), t.id);
            for (const k2 of cards.keys()) if (k2.startsWith(t.id + ':')) cards.delete(k2);
            return send(200, view(getTree.get(t.id), key, oomfKey));
          }
          if (parts[3] === 'oomfs' && !parts[4] && m === 'POST') {
            limit(ip, 'join');
            const b = await body(), handle = needHandle(b.handle);
            const rows = getOomfs.all(t.id);
            if (rows.length >= MAX_ON_TREE) throw { status: 409, msg: 'this tree is full' };
            const old = getOomf.get(t.id, handle);
            if (old) throw { status: 409, msg: old.blocked ? "can't add that one to this tree" : `@${handle} is already on this tree` };
            if (rows.some(o => o.handle.toLowerCase() === handle.toLowerCase())) throw { status: 409, msg: `@${handle} is already on this tree` };
            const r = addMember(t.id, handle);
            face(handle).catch(() => {});
            for (const k2 of cards.keys()) if (k2.startsWith(t.id + ':')) cards.delete(k2);
            const out = view(getTree.get(t.id), key, r.key);
            out.trees = countHandle.get(handle).n;
            return send(201, { key: r.key, tree: out });
          }
          if (parts[3] === 'oomfs' && parts[4] && m === 'DELETE') {
            const o = getOomfById.get(Number(parts[4]) || 0, t.id);
            if (!o) throw { status: 404, msg: 'already gone' };
            if (keyOk(key, t.key)) {
              // Owner removed: stays off this tree for good.
              q('UPDATE oomfs SET blocked=1, top=0 WHERE id=?').run(o.id);
            } else if (keyOk(oomfKey, o.key)) {
              q('DELETE FROM oomfs WHERE id=?').run(o.id);
            } else {
              throw { status: 403, msg: 'not yours to remove' };
            }
            for (const k2 of cards.keys()) if (k2.startsWith(t.id + ':')) cards.delete(k2);
            return send(200, view(getTree.get(t.id), key, oomfKey));
          }
          if (parts[3] === 'top' && m === 'PUT') {
            if (!keyOk(key, t.key)) throw { status: 403, msg: 'not your tree' };
            limit(ip, 'top', 120);
            const b = await body();
            const ids = Array.isArray(b.ids) ? [...new Set(b.ids.map(Number).filter(Number.isInteger))] : null;
            if (!ids || ids.length > MAX_TOP) throw { status: 400, msg: `pick up to ${MAX_TOP} people` };
            const rows = getOomfs.all(t.id);
            if (ids.some(x => !rows.some(o => o.id === x))) throw { status: 400, msg: 'that person is not on this tree' };
            db.exec('BEGIN');
            try {
              q('UPDATE oomfs SET top=0 WHERE tree=?').run(t.id);
              const up = q('UPDATE oomfs SET top=? WHERE id=? AND tree=?');
              ids.forEach((x, i) => up.run(i + 1, x, t.id));
              db.exec('COMMIT');
            } catch (e) {
              try { db.exec('ROLLBACK'); } catch {}
              throw e;
            }
            for (const k2 of cards.keys()) if (k2.startsWith(t.id + ':')) cards.delete(k2);
            return send(200, view(getTree.get(t.id), key, oomfKey));
          }
          throw { status: 405, msg: 'nope' };
        }

        if (parts[1] === 'handles' && parts[2] && m === 'GET') {
          limit(ip, 'handle');
          const handle = needHandle(decodeURIComponent(parts[2]));
          return send(200, { handle, trees: countHandle.get(handle).n });
        }

        if (parts[1] === 'sponsors' && !parts[2] && m === 'GET') {
          return send(200, { sponsors: activeSponsors().map(sponsorOut) });
        }
        if (parts[1] === 'sponsors' && parts[2] && parts[3] && m === 'POST') {
          limit(ip, 'sponsor');
          const spot = Number(parts[2]), kind = parts[3];
          if (!['open', 'visit'].includes(kind)) throw { status: 404, msg: 'not found' };
          const s = activeSponsors().find(x => x.spot === spot);
          if (s) q('INSERT INTO events(kind,subject,day,n) VALUES(?,?,?,1) ON CONFLICT(kind,subject,day) DO UPDATE SET n=n+1').run(kind, s.id, isoDay(now()));
          return send(204, null);
        }

        if (parts[1] === 'stats' && !parts[2] && m === 'GET') {
          limit(ip, 'stats');
          const trees = countTrees.get().n, joins = countJoins.get().n;
          const visits = sumEvents.get('visit').n, opens = sumEvents.get('open').n;
          return send(200, {
            trees: { value: trees, show: trees >= statsMin.trees },
            joins: { value: joins, show: joins >= statsMin.joins },
            visits: { value: visits, show: visits >= statsMin.visits },
            opens: { value: opens, show: opens >= statsMin.visits },
          });
        }
        throw { status: 404, msg: 'not found' };
      }

      if (m !== 'GET' && m !== 'HEAD') throw { status: 405, msg: 'nope' };

      if (parts[0] === 'face' && parts[1]) {
        const handle = needHandle(decodeURIComponent(parts[1]));
        if (!getFace.get(handle)?.img) limit(ip, 'face');
        const f = await face(handle);
        if (!f?.img) return send(404, { error: 'no face' }, JSON_T, { 'cache-control': 'public, max-age=300' });
        return send(200, Buffer.from(f.img), f.type, { 'cache-control': 'public, max-age=86400' });
      }

      if (parts[0] === 'card' && parts[1]) {
        const tid = parts[1].replace(/\.png$/i, '');
        if (tid === (parts[1])) throw { status: 404, msg: 'not found' };
        if (tid === 'home') {
          const faces = Array.from({ length: 17 }, (_, i) => ({ handle: `demo${i}`, demo: i }));
          const png = renderCard({ handle: 'you', look: DEFAULT_LOOK, total: 25, demo: true, faces, top: 2 });
          return send(200, png, 'image/png', { 'cache-control': 'public, max-age=600' });
        }
        const t = needTree(tid);
        const rows = getOomfs.all(t.id);
        const tops = rows.filter(o => o.top).sort((a, b) => a.top - b.top);
        const rest = rows.filter(o => !o.top).reverse();
        const chosen = [...tops, ...rest].slice(0, 17);
        const cacheKey = `${t.id}:${rows.length}:${tops.length}:${hash(t.look).toString('hex').slice(0, 8)}`;
        let png = cards.get(cacheKey);
        if (!png) {
          png = renderCard({
            handle: t.handle, look: JSON.parse(t.look), total: rows.length, top: tops.length,
            faces: chosen.map(o => {
              const f = getFace.get(o.handle);
              return { handle: o.handle, img: f?.img && f.type !== 'image/webp' ? f.img : null, type: f?.type };
            }),
          });
          if (cards.size > 200) cards.delete(cards.keys().next().value);
          cards.set(cacheKey, png);
        }
        return send(200, png, 'image/png', { 'cache-control': 'public, max-age=60' });
      }

      if (parts[0] === 'sponsor-logo' && parts[1]) {
        const file = decodeURIComponent(parts[1]);
        if (!LOGO_RE.test(file) || basename(file) !== file) throw { status: 404, msg: 'not found' };
        const allowed = getSponsors().some(s => s.logo === file);
        if (!allowed) throw { status: 404, msg: 'not found' };
        const p = here('./public/sponsors/' + file);
        if (!existsSync(p)) throw { status: 404, msg: 'not found' };
        const type = /\.svg$/i.test(file) ? 'image/svg+xml' : /\.png$/i.test(file) ? 'image/png' : /\.webp$/i.test(file) ? 'image/webp' : 'image/jpeg';
        return send(200, readFileSync(p), type, { 'cache-control': 'public, max-age=3600' });
      }

      const f = files[url.pathname];
      if (f) {
        let raw = f.raw, gz = f.gz, tag = f.tag;
        if (dev) {
          const disc = here('./public' + url.pathname);
          raw = readFileSync(disc);
          gz = gzipSync(raw);
          tag = `"${hash(raw).toString('hex').slice(0, 16)}"`;
        }
        if (req.headers['if-none-match'] === tag) { res.writeHead(304); return res.end(); }
        const useGz = f.type !== 'font/woff2' && /gzip/.test(req.headers['accept-encoding'] || '');
        return send(200, useGz ? gz : raw, f.type, {
          etag: tag,
          'cache-control': f.type === 'font/woff2' ? 'public, max-age=31536000, immutable' : 'no-cache',
          vary: 'accept-encoding',
          ...(useGz ? { 'content-encoding': 'gzip' } : {}),
        });
      }

      if (url.pathname === '/healthz') return send(200, { ok: true });

      const boot = {
        page: 'home', treeId: null, coffee, sponsorPrice: price, sponsorContact: contact,
      };
      if (url.pathname === '/sponsor' || url.pathname === '/sponsor/') {
        const p = page(origin, null, { ...boot, page: 'sponsor' });
        return send(p.status, p.html, 'text/html');
      }
      if (parts.length === 0) {
        const p = page(origin, null, boot);
        return send(p.status, p.html, 'text/html');
      }
      if (parts.length === 1) {
        const t = getTree.get(parts[0]);
        if (t) {
          const p = page(origin, t, { ...boot, page: 'tree', treeId: t.id });
          return send(p.status, p.html, 'text/html');
        }
        const p = page(origin, null, { ...boot, page: 'missing' }, 404);
        return send(404, p.html, 'text/html');
      }
      throw { status: 404, msg: 'not found' };
    } catch (e) {
      if (!e.status) console.error(e);
      if (!res.headersSent) send(e.status || 500, { error: e.msg || 'something broke. try again.' });
      else res.end();
    }
  });

  server.on('close', () => { clearInterval(sweep); try { db.close(); } catch {} });
  return server;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const port = Number(process.env.PORT) || 3000;
  createApp().listen(port, () => console.log(`oomfmas on http://localhost:${port}`));
}
