import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, parseHandle, validSponsor, normalizeSponsors, sponsorActive } from '../server.js';

const FACE = { img: Buffer.from([0xff, 0xd8, 0xff, 0xd9]), type: 'image/jpeg' };
let server, base, dir, clock = Date.UTC(2026, 11, 13, 12), sponsorsPath;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'oomfmas-'));
  sponsorsPath = join(dir, 'sponsors.json');
  writeFileSync(sponsorsPath, JSON.stringify([
    { name: 'Acme', logo: 'acme.png', colour: '#2f8f83', line: 'we make things', link: 'https://example.com/a', spot: 1, start: '2026-12-01', end: '2026-12-31' },
    { name: 'Old', logo: 'old.png', colour: '#d94f6a', line: 'gone', link: 'https://example.com/b', spot: 2, start: '2026-11-01', end: '2026-11-30' },
    { name: 'Bad', logo: '../x.png', colour: '#ffffff', line: 'nope', link: 'http://example.com', spot: 3, start: '2026-12-01', end: '2026-12-31' },
  ]));
  server = createApp({
    dbPath: ':memory:',
    sponsorsPath,
    lookup: async () => FACE,
    now: () => clock,
    limits: { tree: 10_000, join: 10_000, view: 10_000, top: 10_000, handle: 10_000, stats: 10_000, sponsor: 10_000 },
    statsMin: { trees: 2, joins: 2, visits: 1 },
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server.close();
  try { rmSync(dir, { recursive: true, force: true }); } catch {}
});

const api = (p, { method = 'GET', body, key, oomfKey } = {}) => fetch(base + p, {
  method,
  headers: {
    ...(body ? { 'content-type': 'application/json' } : {}),
    ...(key ? { 'x-tree-key': key } : {}),
    ...(oomfKey ? { 'x-oomf-key': oomfKey } : {}),
  },
  body: body ? JSON.stringify(body) : undefined,
});

async function makeTree(handle, extra = {}) {
  const r = await api('/api/trees', { method: 'POST', body: { handle, ...extra } });
  assert.equal(r.status, 201);
  return r.json();
}

test('a new tree puts the owner on it and hands back an owner key', async () => {
  const { key, tree } = await makeTree('alice');
  assert.match(key, /^[A-Za-z0-9_-]{20,}$/);
  assert.equal(tree.handle, 'alice');
  assert.equal(tree.owner, true);
  assert.equal(tree.count, 1);
  assert.equal(tree.me.handle, 'alice');
  assert.equal(tree.oomfs[0].handle, 'alice');
});

test('the owner key is not needed to look at a tree', async () => {
  const { tree } = await makeTree('bob');
  const r = await api(`/api/trees/${tree.id}`);
  const pub = await r.json();
  assert.equal(pub.owner, false);
  assert.equal(pub.me, null);
  assert.equal(pub.count, 1);
});

test('a wrong owner key cannot change anything', async () => {
  const { tree } = await makeTree('carol');
  const r = await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: 'dave' }, key: 'not-the-key' });
  assert.equal(r.status, 201); // joining is open, but the key is ignored
  const patch = await api(`/api/trees/${tree.id}`, { method: 'PATCH', body: { look: {} }, key: 'not-the-key' });
  assert.equal(patch.status, 403);
});

test('joining gives a member key, and the same handle twice is refused', async () => {
  const { tree } = await makeTree('erin');
  const r = await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: 'Frank' } });
  assert.equal(r.status, 201);
  const j = await r.json();
  assert.match(j.key, /^[A-Za-z0-9_-]{20,}$/);
  assert.equal(j.tree.count, 2);
  assert.equal(j.tree.me.handle, 'Frank');

  const dup = await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: 'frank' } });
  assert.equal(dup.status, 409);
  assert.match((await dup.json()).error, /already on this tree/);
});

test('a member can take themselves off with their member key only', async () => {
  const { key, tree } = await makeTree('gina');
  const j = await (await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: 'hank' } })).json();
  const id = j.tree.me.id;

  const bad = await api(`/api/trees/${tree.id}/oomfs/${id}`, { method: 'DELETE' });
  assert.equal(bad.status, 403);

  const ok = await api(`/api/trees/${tree.id}/oomfs/${id}`, { method: 'DELETE', oomfKey: j.key });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).count, 1);
  assert.equal(key.length > 0, true);
});

test('owner removal bans that handle from the tree', async () => {
  const { key, tree } = await makeTree('ivy');
  const j = await (await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: 'jo' } })).json();
  const rid = j.tree.me.id;

  const rm = await api(`/api/trees/${tree.id}/oomfs/${rid}`, { method: 'DELETE', key });
  assert.equal(rm.status, 200);
  assert.equal((await rm.json()).count, 1);

  const again = await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: 'jo' } });
  assert.equal(again.status, 409);
  assert.match((await again.json()).error, /can't add that one/);
});

test('the top row is up to five, ordered, and owner only', async () => {
  const { key, tree } = await makeTree('kim');
  const ids = [tree.oomfs[0].id];
  for (const h of ['lee', 'max', 'nia', 'omar', 'pia']) {
    const j = await (await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: h } })).json();
    ids.push(j.tree.oomfs.at(-1).id);
  }

  const five = await api(`/api/trees/${tree.id}/top`, { method: 'PUT', body: { ids: ids.slice(1, 6) }, key });
  assert.equal(five.status, 200);
  const top = (await five.json()).oomfs.filter(o => o.top).sort((a, b) => a.top - b.top).map(o => o.handle);
  assert.deepEqual(top, ['lee', 'max', 'nia', 'omar', 'pia']);

  const six = await api(`/api/trees/${tree.id}/top`, { method: 'PUT', body: { ids }, key });
  assert.equal(six.status, 400);

  const stranger = await api(`/api/trees/${tree.id}/top`, { method: 'PUT', body: { ids: ids.slice(0, 1) } });
  assert.equal(stranger.status, 403);

  const notHere = await api(`/api/trees/${tree.id}/top`, { method: 'PUT', body: { ids: [999999] }, key });
  assert.equal(notHere.status, 400);
});

test('a tree fills to 300 and then says no', async () => {
  const { tree } = await makeTree('owner300');
  for (let i = 1; i < 300; i++) {
    const r = await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: `p${i}` } });
    assert.equal(r.status, 201);
  }
  const full = await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: 'onelate' } });
  assert.equal(full.status, 409);
  assert.match((await full.json()).error, /full/);
});

test('making your own tree from a friend adds the friend already', async () => {
  const alice = await makeTree('alice2');
  const r = await api('/api/trees', { method: 'POST', body: { handle: 'bob2', from: alice.tree.id } });
  assert.equal(r.status, 201);
  const { tree } = await r.json();
  assert.equal(tree.handle, 'bob2');
  assert.equal(tree.count, 2);
  assert.deepEqual(tree.oomfs.map(o => o.handle.toLowerCase()).sort(), ['alice2', 'bob2']);
  assert.equal(tree.oomfs.find(o => o.handle === 'bob2').key, undefined);
});

test('joining tells you how many trees that handle is on', async () => {
  const a = await makeTree('counta');
  const b = await makeTree('countb');
  const first = await (await api(`/api/trees/${a.tree.id}/oomfs`, { method: 'POST', body: { handle: 'twotrees' } })).json();
  assert.equal(first.tree.trees, 1);
  const second = await (await api(`/api/trees/${b.tree.id}/oomfs`, { method: 'POST', body: { handle: 'twotrees' } })).json();
  assert.equal(second.tree.trees, 2);
});

test('bad handles, missing json and wrong content types get clean errors', async () => {
  assert.equal(parseHandle('@nasa'), 'nasa');
  assert.equal(parseHandle('https://x.com/nasa/'), 'nasa');
  assert.equal(parseHandle('x.com/nasa'), 'nasa');
  assert.equal(parseHandle('nasa!'), null);
  assert.equal(parseHandle('a'.repeat(16)), null);
  assert.equal(parseHandle(''), null);

  const bad = await api('/api/trees', { method: 'POST', body: { handle: 'has space' } });
  assert.equal(bad.status, 400);

  const noJson = await fetch(base + '/api/trees', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' });
  assert.equal(noJson.status, 415);

  const broken = await fetch(base + '/api/trees', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' });
  assert.equal(broken.status, 400);

  const big = await fetch(base + '/api/trees', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ handle: 'nasa', pad: 'x'.repeat(5000) }),
  });
  assert.equal(big.status, 413);
});

test('tree pages get their own share tags, and a missing tree is a 404', async () => {
  const { tree } = await makeTree('quinn');
  const html = await (await fetch(`${base}/${tree.id}`)).text();
  assert.match(html, /<title>@quinn&#39;s tree<\/title>/);
  assert.match(html, /property="og:image" content="[^"]+\/card\/quinn-[a-f0-9]+\.png\?n=1&#38;t=0"/);
  assert.match(html, /name="twitter:card" content="summary_large_image"/);
  assert.ok(html.includes('window.__BOOT__={"page":"tree"'));

  const missing = await fetch(`${base}/nope-00000000`);
  assert.equal(missing.status, 404);
});

test('the link picture is a real png and gets redrawn as the tree grows', async () => {
  const { tree } = await makeTree('rosa');
  const one = await fetch(`${base}/card/${tree.id}.png?n=1&t=0`);
  assert.equal(one.status, 200);
  assert.equal(one.headers.get('content-type'), 'image/png');
  const a = Buffer.from(await one.arrayBuffer());
  assert.equal(a.slice(0, 4).toString('hex'), '89504e47');

  await api(`/api/trees/${tree.id}/oomfs`, { method: 'POST', body: { handle: 'sam' } });
  const two = await fetch(`${base}/card/${tree.id}.png?n=2&t=0`);
  const b = Buffer.from(await two.arrayBuffer());
  assert.equal(b.slice(0, 4).toString('hex'), '89504e47');
  assert.notEqual(a.toString('base64'), b.toString('base64'));
});

test('faces are fetched once and served from the saved copy', async () => {
  let calls = 0;
  const s2 = createApp({ dbPath: ':memory:', lookup: async () => { calls++; return FACE; }, now: () => clock });
  await new Promise(r => s2.listen(0, '127.0.0.1', r));
  const b2 = `http://127.0.0.1:${s2.address().port}`;
  try {
    const r1 = await fetch(`${b2}/face/nasa`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get('content-type'), 'image/jpeg');
    const r2 = await fetch(`${b2}/face/nasa`);
    assert.equal(r2.status, 200);
    assert.equal(calls, 1);
  } finally {
    s2.close();
  }
});

test('sponsor rules: https only, safe logo names, one per spot, date windows', () => {
  assert.equal(validSponsor({ name: 'A', logo: 'a.png', colour: '#AABBCC', line: 'x', link: 'https://a.co', spot: 1, start: '2026-12-01', end: '2026-12-02' }).colour, '#aabbcc');
  assert.equal(validSponsor({ name: 'A', logo: 'a.png', colour: '#abc', link: 'https://a.co', spot: 1, start: '2026-12-01', end: '2026-12-02' }), null);
  assert.equal(validSponsor({ name: 'A', logo: 'a.png', colour: '#aabbcc', link: 'http://a.co', spot: 1, start: '2026-12-01', end: '2026-12-02' }), null);
  assert.equal(validSponsor({ name: 'A', logo: '../a.png', colour: '#aabbcc', link: 'https://a.co', spot: 1, start: '2026-12-01', end: '2026-12-02' }), null);
  assert.equal(validSponsor({ name: 'A', logo: 'a.png', colour: '#aabbcc', link: 'https://a.co', spot: 4, start: '2026-12-01', end: '2026-12-02' }), null);
  assert.equal(validSponsor({ name: 'A', logo: 'a.png', colour: '#aabbcc', link: 'https://a.co', spot: 1, start: '2026-12-02', end: '2026-12-01' }), null);

  const two = normalizeSponsors([
    { name: 'One', logo: 'a.png', colour: '#aabbcc', link: 'https://a.co', spot: 1, start: '2026-12-01', end: '2026-12-02' },
    { name: 'Two', logo: 'b.png', colour: '#aabbcc', link: 'https://b.co', spot: 1, start: '2026-12-01', end: '2026-12-02' },
    { name: 'Three', logo: 'c.png', colour: '#aabbcc', link: 'https://c.co', spot: 2, start: '2026-12-01', end: '2026-12-02' },
  ]);
  assert.equal(two.length, 2);
  assert.deepEqual(two.map(s => s.spot), [1, 2]);

  const s = two[0];
  assert.equal(sponsorActive(s, Date.UTC(2026, 11, 1, 0, 0, 1)), true);
  assert.equal(sponsorActive(s, Date.UTC(2026, 11, 2, 23, 59, 59)), true);
  assert.equal(sponsorActive(s, Date.UTC(2026, 11, 3, 0, 0, 0)), false);
  assert.equal(sponsorActive(s, Date.UTC(2026, 10, 30, 23, 59, 59)), false);
});

test('the sponsor feed only shows live sponsors, and click counts are daily totals', async () => {
  const r = await api('/api/sponsors');
  const { sponsors } = await r.json();
  assert.deepEqual(sponsors.map(s => s.name), ['Acme']);
  assert.equal(sponsors[0].logo, '/sponsor-logo/acme.png');
  assert.equal(sponsors[0].link, 'https://example.com/a');

  for (let i = 0; i < 3; i++) await api('/api/sponsors/1/open', { method: 'POST' });
  for (let i = 0; i < 2; i++) await api('/api/sponsors/1/visit', { method: 'POST' });
  await api('/api/sponsors/2/visit', { method: 'POST' }); // expired, must not count

  const stats = await (await api('/api/stats')).json();
  assert.equal(stats.opens.value, 3);
  assert.equal(stats.visits.value, 2);
  assert.equal(stats.opens.show, true);
});
