import { TreeScene } from './scene.js';
import { demoMembers, drawDemoFace } from './demo.js';
import { DEFAULT_LOOK, MAX_TOP } from '../looks.js';
import { paintStill, recordVideo, videoSupported, download } from './export.js';

const BOOT = window.__BOOT__ || { page: 'home' };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const LS = { owner: 'oomfmas.ownerKeys', member: 'oomfmas.memberKeys', handle: 'oomfmas.handle' };
const readMap = k => { try { const v = JSON.parse(localStorage.getItem(k) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const writeMap = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } };
const validHandle = h => /^[A-Za-z0-9_]{1,15}$/.test(h);
const cleanHandle = v => {
  let s = String(v || '').trim().replace(/^@+/, '');
  const m = s.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/i);
  if (m) s = m[1];
  return s;
};
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const LETTER = ['#c8324a', '#2f8f83', '#3f6fdc', '#d4772a', '#8458c9', '#c94f84', '#207e63'];
const wait = ms => new Promise(r => setTimeout(r, ms));

const app = {
  page: BOOT.page,
  treeId: BOOT.treeId || null,
  tree: null,
  scene: null,
  look: DEFAULT_LOOK,
  ownerKey: '',
  memberKey: '',
  me: null,
  handle: localStorage.getItem(LS.handle) || '',
  demos: BOOT.page === 'home' || BOOT.page === 'missing',
  poll: 0,
  refreshing: false,
  sponsors: [],
  share: { shape: '9:16', blob: null, ext: 'png', video: false },
  reduced: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false,
  counted: new Set(),
  busy: false,
};

// ---------------------------------------------------------------- tiny helpers

let toastTimer = 0;
function toast(msg, ms = 3200) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

function dialog(id) {
  const el = typeof id === 'string' ? $(id) : id;
  return {
    el,
    open() { if (!el.open) el.showModal(); },
    close() { if (el.open) el.close(); },
  };
}

function letterAvatar(handle) {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = LETTER[hashStr(handle) % LETTER.length];
  x.fillRect(0, 0, 96, 96);
  x.fillStyle = '#fff';
  x.font = '700 52px "Bagel Fat One", system-ui, sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.fillText((handle[0] || '?').toUpperCase(), 48, 52);
  return c.toDataURL();
}

const demoCache = new Map();
function demoImage(i) {
  if (demoCache.has(i)) return demoCache.get(i);
  const c = document.createElement('canvas');
  c.width = c.height = 200;
  const x = c.getContext('2d');
  drawDemoFace(x, i);
  const url = c.toDataURL();
  demoCache.set(i, url);
  return url;
}

function faceUrl(handle, demo) {
  return demo != null ? demoImage(demo) : '/face/' + encodeURIComponent(handle);
}

function avatar(handle, demo, size = 38) {
  const img = document.createElement('img');
  img.width = size;
  img.height = size;
  img.alt = '';
  img.loading = 'lazy';
  img.src = faceUrl(handle, demo);
  img.addEventListener('error', () => { img.src = letterAvatar(handle); }, { once: true });
  return img;
}

function when(ms) {
  const s = Math.max(0, Math.round((Date.now() - Number(ms)) / 1000));
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86400) return `${Math.round(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)}d ago`;
  return new Date(Number(ms)).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function plural(n, one, many) { return `${n} ${n === 1 ? one : many}`; }

// ---------------------------------------------------------------- api

async function api(path, { method = 'GET', body } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (app.memberKey) headers['x-oomf-key'] = app.memberKey;
  if (app.ownerKey) headers['x-tree-key'] = app.ownerKey;
  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: 'same-origin',
  });
  if (res.status === 204) return null;
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    const err = new Error(data?.error || 'something broke. try again.');
    err.status = res.status;
    throw err;
  }
  return data;
}

// ---------------------------------------------------------------- boot

async function main() {
  window.__oomf = app;
  setupCoffee();
  bindDialogs();
  bindBar();

  if (app.page === 'sponsor') return sponsorPage();

  initScene();
  bindForms();
  await loadSponsors();

  if (app.page === 'home') startDemo();
  else if (app.page === 'tree' && app.treeId) startTree();
  else if (app.page === 'missing') showGone();
  else startDemo();
}

function initScene() {
  const canvas = $('#scene');
  try {
    app.scene = new TreeScene(canvas, { demo: app.demos, reduced: app.reduced });
    app.scene.onFace = openFace;
    app.scene.onPresent = openPresent;
    app.scene.onEmpty = () => { window.location.href = '/sponsor'; };
    canvas.addEventListener('pointerdown', () => { try { canvas.focus({ preventScroll: true }); } catch { /* old browser */ } });
  } catch (e) {
    console.warn('3d failed, showing the picture', e);
    canvas.hidden = true;
    const img = $('#fallback');
    img.hidden = false;
    img.src = app.treeId ? `/card/${app.treeId}.png` : '/card/home.png';
  }
  window.addEventListener('resize', () => app.scene?.resize());
}

async function loadSponsors() {
  try {
    const data = await api('/api/sponsors');
    app.sponsors = Array.isArray(data?.sponsors) ? data.sponsors : [];
    app.scene?.setSponsors(app.sponsors);
  } catch { /* presents stay plain */ }
}

function setupCoffee() {
  const url = BOOT.coffee;
  if (!url) return;
  const a = $('#coffee-link');
  a.href = url;
  a.hidden = false;
  const line = $('#coffee-line');
  line.hidden = false;
  $('#coffee-line-link').href = url;
  $('#coffee-go').href = url;
}

function startDemo() {
  app.demos = true;
  document.body.classList.add('is-home');
  $('#home').hidden = false;
  $('#tree-head').hidden = true;
  $('#banner').hidden = true;
  app.scene?.setLook(DEFAULT_LOOK);
  app.scene?.setMembers(demoMembers(), { owner: false });
  if (app.scene) app.scene.spin = 0;
  $('#join-btn').textContent = 'make my tree';
  $('#dock-hint').textContent = 'no sign in. just your @.';
  setDockMode('join');
  if (app.handle) $('#handle').value = app.handle;
}

function showGone() {
  document.body.classList.add('is-home');
  $('#home').hidden = false;
  $('#home h1').innerHTML = 'that tree is gone';
  $('#home p').textContent = 'make your own and start a new one.';
  app.demos = true;
  app.treeId = null;
  app.scene?.setLook(DEFAULT_LOOK);
  app.scene?.setMembers(demoMembers(), { owner: false });
  $('#join-btn').textContent = 'make my tree';
  $('#dock-hint').textContent = 'your face first. then your friends.';
  setDockMode('join');
  document.title = 'oomfmas';
}

// ---------------------------------------------------------------- tree

async function startTree() {
  const owners = readMap(LS.owner);
  const members = readMap(LS.member);
  app.ownerKey = owners[app.treeId] || '';
  app.memberKey = members[app.treeId] || '';

  const frag = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const k = frag.get('k');
  if (k && /^[A-Za-z0-9_-]{16,64}$/.test(k)) {
    app.ownerKey = k;
    owners[app.treeId] = k;
    writeMap(LS.owner, owners);
    try { history.replaceState(null, '', window.location.pathname + window.location.search); } catch { /* fine */ }
    toast('manage link saved to this browser', 4200);
  }

  await refresh({ initial: true });
  if (!app.tree) return;
  startPoll();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && app.treeId) refresh();
  });
  // the tree starts still (settle + sway give it life) so the first faces read
  if (app.scene) app.scene.spin = 0;
}

function startPoll() {
  clearInterval(app.poll);
  const every = (app.tree?.count || 0) > 220 ? 2500 : 4500;
  app.poll = setInterval(() => {
    if (document.hidden || app.busy) return;
    refresh();
  }, every);
}

async function refresh({ initial = false } = {}) {
  if (!app.treeId || app.refreshing) return;
  app.refreshing = true;
  try {
    const t = await api('/api/trees/' + encodeURIComponent(app.treeId));
    const seen = new Set((app.tree?.oomfs || []).map(o => String(o.id)));
    const drops = initial ? [] : t.oomfs.map(o => String(o.id)).filter(id => !seen.has(id));
    app.tree = t;
    app.me = t.me || null;
    app.look = t.look || DEFAULT_LOOK;
    app.scene?.setLook(app.look);
    app.scene?.setMembers(t.oomfs, { dropKeys: drops, owner: !!t.owner });
    if (app.scene && initial) app.scene.demo = false;
    renderTree(t);
    if (!initial && drops.length) announce(drops);
    if (t.me) loadTreesCount(t.me.handle);
  } catch (e) {
    if (e.status === 404) showGone();
    else if (!initial) toast(e.message);
    else toast(e.message, 5000);
  } finally {
    app.refreshing = false;
  }
}

function renderTree(t) {
  document.body.classList.remove('is-home');
  $('#home').hidden = true;
  $('#tree-head').hidden = false;
  document.title = `@${t.handle}'s tree`;
  $('#tree-title').textContent = `@${t.handle}'s tree`;
  const n = t.count;
  $('#tree-count').textContent = n === 0 ? 'nobody on it yet' : `${plural(n, 'oomf', 'oomfs')} on it`;

  if (t.me) {
    app.handle = t.me.handle;
    try { localStorage.setItem(LS.handle, t.me.handle); } catch { /* fine */ }
    $('#you-handle').textContent = '@' + t.me.handle;
    const img = $('#you-face');
    img.src = faceUrl(t.me.handle, t.me.demo);
    img.alt = `@${t.me.handle}`;
    img.onerror = () => { img.src = letterAvatar(t.me.handle); };
    $('#manage-link').hidden = !t.owner;
    const ownRow = t.owner && t.me && t.me.handle.toLowerCase() === t.handle.toLowerCase();
    $('#remove-me').hidden = !!ownRow;
    setDockMode('joined');
  } else {
    setDockMode('join');
    $('#join-btn').textContent = t.full ? 'tree is full' : 'get on my tree';
    $('#join-btn').disabled = !!t.full;
    $('#dock-hint').textContent = t.full ? 'this one is full. make your own.' : 'your face goes on this tree. no sign in.';
    if (t.full) {
      $('#join-btn').textContent = 'make your own';
      $('#join-btn').disabled = false;
    }
    if (app.handle && !$('#handle').value) $('#handle').value = app.handle;
  }

  if (t.owner) {
    const owners = readMap(LS.owner);
    if (app.ownerKey) { owners[t.id] = app.ownerKey; writeMap(LS.owner, owners); }
  }
}

function setDockMode(mode) {
  $('#join-form').hidden = mode !== 'join';
  $('#joined').hidden = mode !== 'joined';
}

async function loadTreesCount(handle) {
  if (app.counted.has(handle)) return;
  app.counted.add(handle);
  try {
    const d = await api('/api/handles/' + encodeURIComponent(handle));
    updateTreesCount(d.trees);
  } catch { /* quiet */ }
}

function updateTreesCount(n) {
  const el = $('#you-trees');
  if (el) el.textContent = n == null ? '' : `you're on ${plural(n, 'tree', 'trees')}`;
}

function announce(ids) {
  const members = ids.map(id => app.tree.oomfs.find(o => String(o.id) === String(id))).filter(Boolean);
  if (!members.length) return;
  const first = members[0];
  const text = members.length === 1
    ? `@${first.handle} just got on the tree`
    : `@${first.handle} and ${members.length - 1} other${members.length > 2 ? 's' : ''} just got on`;
  const banner = $('#banner');
  $('#banner-btn').textContent = text;
  banner.hidden = false;
  $('#banner-btn').onclick = () => { banner.hidden = true; openFace(first); };
  $('#banner-x').onclick = () => { banner.hidden = true; };
  clearTimeout(announce.timer);
  announce.timer = setTimeout(() => { banner.hidden = true; }, 9000);
}

// ---------------------------------------------------------------- forms

function bindForms() {
  // live avatar preview inside the field: letter first, photo when it loads
  // (the server caches /face per handle, so this also warms your join drop)
  {
    const input = $('#handle');
    const field = input.closest('.field');
    const face = document.createElement('img');
    face.className = 'field-face';
    face.alt = '';
    face.hidden = true;
    field.insertBefore(face, input);
    let timer = 0, shownFor = '';
    const show = () => {
      const h = cleanHandle(input.value);
      if (!h || !validHandle(h)) { face.hidden = true; shownFor = ''; return; }
      if (h.toLowerCase() === shownFor) return;
      shownFor = h.toLowerCase();
      face.hidden = false;
      face.src = letterAvatar(h);
      const probe = new Image();
      probe.onload = () => { if (shownFor === h.toLowerCase()) face.src = probe.src; };
      probe.onerror = () => {};
      probe.src = '/face/' + encodeURIComponent(h);
    };
    input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(show, 350); });
    input.addEventListener('blur', show);
    if (input.value) show();
  }

  $('#join-form').addEventListener('submit', async e => {
    e.preventDefault();
    if (app.busy) return;
    const input = $('#handle');
    const handle = cleanHandle(input.value);
    if (!validHandle(handle)) {
      toast('that looks like a made up @. try again.');
      input.focus();
      return;
    }
    app.busy = true;
    const btn = $('#join-btn');
    const label = btn.textContent;
    btn.disabled = true;
    btn.textContent = app.treeId && app.tree && !app.tree.full ? 'getting on…' : 'making it…';
    try {
      if (!app.treeId || app.tree?.full) await createTree(handle, app.treeId || null);
      else await joinTree(handle);
    } catch (err) {
      toast(err.message, 4600);
      btn.disabled = false;
      btn.textContent = label;
    } finally {
      app.busy = false;
    }
  });

  $('#make-own').addEventListener('click', async () => {
    if (app.busy) return;
    const handle = app.me?.handle || app.handle || cleanHandle($('#handle').value);
    if (!validHandle(handle)) { toast('type your @ first.'); return; }
    app.busy = true;
    const btn = $('#make-own');
    btn.disabled = true;
    btn.textContent = 'making it…';
    try { await createTree(handle, app.treeId); }
    catch (e) { toast(e.message); btn.disabled = false; btn.textContent = 'make your own'; }
    finally { app.busy = false; }
  });

  $('#remove-me').addEventListener('click', removeMe);
  $('#face-remove').addEventListener('click', removeMe);
  $('#whos').addEventListener('click', openWhos);
  $('#manage-link').addEventListener('click', openManage);
  $('#banner-x').addEventListener('click', () => { $('#banner').hidden = true; });

  $('#copy-manage').addEventListener('click', async () => {
    const input = $('#manage-url');
    try {
      await navigator.clipboard.writeText(input.value);
      toast('private link copied. keep it to yourself.');
    } catch {
      input.select();
      toast('press ctrl+c to copy the private link.');
    }
  });
}

async function createTree(handle, from) {
  const body = { handle, look: DEFAULT_LOOK };
  if (from) body.from = from;
  const { key, tree } = await api('/api/trees', { method: 'POST', body });
  const owners = readMap(LS.owner);
  owners[tree.id] = key;
  writeMap(LS.owner, owners);
  try { localStorage.setItem(LS.handle, handle); } catch { /* fine */ }
  window.location.href = '/' + tree.id;
}

async function joinTree(handle) {
  if (!app.tree) return;
  if (app.tree.full) {
    toast('this tree is full. make your own.');
    return;
  }
  const { key, tree } = await api(`/api/trees/${encodeURIComponent(app.treeId)}/oomfs`, {
    method: 'POST',
    body: { handle },
  });
  app.memberKey = key;
  const members = readMap(LS.member);
  members[app.treeId] = key;
  writeMap(LS.member, members);
  app.tree = tree;
  app.me = tree.me;
  app.handle = handle;
  try { localStorage.setItem(LS.handle, handle); } catch { /* fine */ }
  app.scene?.setLook(tree.look);
  if (app.scene) app.scene.spin = 0;
  app.scene?.setMembers(tree.oomfs, { dropKeys: [String(tree.me.id)], owner: !!tree.owner });
  renderTree(tree);
  if (tree.trees != null) updateTreesCount(tree.trees);
  $('#handle').value = '';
  startPoll();
  toast(`@${handle} is on the tree.`, 3600);
  buyCoffeeNudge();
}

async function removeMe() {
  if (!app.me || !app.treeId) return;
  const id = app.me.id;
  try {
    const t = await api(`/api/trees/${encodeURIComponent(app.treeId)}/oomfs/${id}`, { method: 'DELETE' });
    const members = readMap(LS.member);
    delete members[app.treeId];
    writeMap(LS.member, members);
    app.memberKey = '';
    app.me = null;
    app.tree = t;
    app.scene?.setMembers(t.oomfs, { owner: !!t.owner });
    renderTree(t);
    dialog('#sheet-face').close();
    toast('off the tree.');
    startPoll();
  } catch (e) {
    toast(e.message);
  }
}

// ---------------------------------------------------------------- face + lists

function openFace(member) {
  const img = $('#face-img');
  img.src = faceUrl(member.handle, member.demo);
  img.alt = `@${member.handle}`;
  img.onerror = () => { img.src = letterAvatar(member.handle); };
  $('#face-handle').textContent = '@' + member.handle;
  const bits = [];
  if (member.made) bits.push(`joined ${when(member.made)}`);
  if (member.top) bits.push('on the top row');
  if (member.demo != null) bits.push('made up for the demo');
  $('#face-meta').textContent = bits.join(' · ');
  const link = $('#face-link');
  if (member.demo != null) {
    link.hidden = true;
    $('#face-meta').textContent = 'one of the made-up faces. the real tree is yours.';
  } else {
    link.hidden = false;
    link.href = 'https://x.com/' + encodeURIComponent(member.handle);
  }
  const mine = app.tree?.me && member.id === app.tree.me.id;
  const removable = mine && !member.demo;
  $('#face-remove').hidden = !removable;
  dialog('#sheet-face').open();
}

function openWhos() {
  const list = $('#whos-list');
  list.textContent = '';
  const rows = [...(app.tree?.oomfs || [])].sort((a, b) => (b.made || 0) - (a.made || 0) || b.id - a.id);
  if (!rows.length) {
    const li = document.createElement('li');
    li.textContent = 'nobody yet. be first.';
    list.append(li);
  }
  for (const m of rows) {
    const li = document.createElement('li');
    li.tabIndex = 0;
    li.setAttribute('role', 'button');
    li.setAttribute('aria-label', `@${m.handle}, joined ${when(m.made)}`);
    li.append(avatar(m.handle, m.demo));
    const w = document.createElement('div');
    w.className = 'who2';
    const b = document.createElement('b');
    b.textContent = '@' + m.handle;
    const s = document.createElement('span');
    s.textContent = (app.tree.me && m.id === app.tree.me.id ? 'you · ' : '') + 'joined ' + when(m.made);
    w.append(b, s);
    li.append(w);
    if (m.top) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = 'top';
      li.append(tag);
    }
    const open = () => openFace(m);
    li.addEventListener('click', open);
    li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    list.append(li);
  }
  dialog('#sheet-whos').open();
}

function openManage() {
  if (!app.tree?.owner || !app.ownerKey) {
    toast('only the tree owner can do that.');
    return;
  }
  const base = window.location.origin + '/' + app.treeId;
  $('#manage-url').value = base + '#k=' + app.ownerKey;
  $('#top-max').textContent = String(MAX_TOP);
  renderTopPicker();
  renderManageList();
  dialog('#sheet-manage').open();
}

let savingTop = false;
function renderTopPicker() {
  const picker = $('#top-picker');
  picker.textContent = '';
  const rows = [...(app.tree?.oomfs || [])].sort((a, b) => (a.id || 0) - (b.id || 0));
  const topIds = rows.filter(o => o.top).sort((a, b) => a.top - b.top).map(o => o.id);
  for (const m of rows) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick' + (topIds.includes(m.id) ? ' on' : '');
    b.setAttribute('aria-pressed', topIds.includes(m.id) ? 'true' : 'false');
    b.append(avatar(m.handle, m.demo, 54));
    const name = document.createElement('span');
    name.textContent = '@' + m.handle;
    b.append(name);
    b.addEventListener('click', () => toggleTop(m.id, topIds));
    picker.append(b);
  }
  for (let i = topIds.length; i < MAX_TOP; i++) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'pick empty';
    b.disabled = true;
    b.setAttribute('aria-label', 'empty top spot');
    const circle = document.createElement('span');
    circle.className = 'empty';
    circle.textContent = '+';
    const name = document.createElement('span');
    name.textContent = 'open';
    b.append(circle, name);
    picker.append(b);
  }
}

async function toggleTop(id, topIds) {
  if (savingTop) return;
  const next = topIds.includes(id) ? topIds.filter(x => x !== id) : [...topIds, id];
  if (next.length > MAX_TOP) { toast(`that's ${MAX_TOP} already. take one off first.`); return; }
  savingTop = true;
  try {
    const t = await api(`/api/trees/${encodeURIComponent(app.treeId)}/top`, { method: 'PUT', body: { ids: next } });
    app.tree = t;
    app.scene?.setMembers(t.oomfs, { owner: !!t.owner });
    renderTopPicker();
    renderManageList();
    renderTree(t);
  } catch (e) {
    toast(e.message);
  } finally {
    savingTop = false;
  }
}

function renderManageList() {
  const list = $('#manage-list');
  list.textContent = '';
  const rows = [...(app.tree?.oomfs || [])].sort((a, b) => (b.made || 0) - (a.made || 0) || b.id - a.id);
  for (const m of rows) {
    const li = document.createElement('li');
    li.append(avatar(m.handle, m.demo));
    const w = document.createElement('div');
    w.className = 'who2';
    const b = document.createElement('b');
    b.textContent = '@' + m.handle + (m.id === app.tree.me?.id ? ' (you)' : '');
    const s = document.createElement('span');
    s.textContent = 'joined ' + when(m.made);
    w.append(b, s);
    li.append(w);
    if (m.top) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = 'top';
      li.append(tag);
    }
    const rm = document.createElement('button');
    rm.type = 'button';
    rm.className = 'mini';
    rm.textContent = 'remove';
    rm.addEventListener('click', async () => {
      if (rm.dataset.armed !== '1') {
        rm.dataset.armed = '1';
        rm.textContent = 'sure?';
        setTimeout(() => { if (rm.dataset.armed === '1') { rm.dataset.armed = ''; rm.textContent = 'remove'; } }, 3500);
        return;
      }
      rm.disabled = true;
      try {
        const t = await api(`/api/trees/${encodeURIComponent(app.treeId)}/oomfs/${m.id}`, { method: 'DELETE' });
        app.tree = t;
        app.scene?.setMembers(t.oomfs, { owner: !!t.owner });
        renderTopPicker();
        renderManageList();
        renderTree(t);
        toast(`@${m.handle} is off the tree.`);
      } catch (e) {
        toast(e.message);
        rm.disabled = false;
      }
    });
    li.append(rm);
    list.append(li);
  }
}

// ---------------------------------------------------------------- presents

function openPresent(present) {
  const s = present?.sponsor;
  if (!s) { window.location.href = '/sponsor'; return; }
  const sheet = dialog('#sheet-sponsor');
  const logo = $('#sp-logo');
  logo.src = s.logo;
  logo.alt = s.name + ' logo';
  logo.hidden = false;
  $('#sp-name').textContent = s.name;
  $('#sp-line').textContent = s.line || '';
  const visit = $('#sp-visit');
  visit.href = s.link;
  visit.dataset.spot = String(s.spot);
  visit.onclick = () => countSponsor(s.spot, 'visit');
  countSponsor(s.spot, 'open');
  sheet.open();
}

function countSponsor(spot, kind) {
  try {
    fetch(`/api/sponsors/${spot}/${kind}`, { method: 'POST', keepalive: true }).catch(() => {});
  } catch { /* counted or not, the link still works */ }
}

function bindBar() {
  const share = () => openShare();
  $('#share-btn').addEventListener('click', share);
  $('#share-btn-2').addEventListener('click', share);
  $('#spin-btn').addEventListener('click', () => app.scene?.spinKick());
  $('#sponsor-link').addEventListener('click', () => { window.location.href = '/sponsor'; });
}

function bindDialogs() {
  for (const el of $$('dialog')) {
    el.addEventListener('click', e => {
      if (e.target === el) el.close();
      if (e.target.closest?.('[data-close]')) el.close();
    });
  }
}

// ---------------------------------------------------------------- share

function shapeSize(shape) {
  return shape === '1:1' ? { w: 1080, h: 1080 } : { w: 1080, h: 1920 };
}

function clearPreview() {
  const box = $('.share-preview');
  box.textContent = '';
  const canvas = document.createElement('canvas');
  canvas.id = 'share-canvas';
  box.append(canvas);
  return canvas;
}

function previewVideo(blob) {
  const box = $('.share-preview');
  box.textContent = '';
  const v = document.createElement('video');
  v.src = URL.createObjectURL(blob);
  v.controls = true;
  v.loop = true;
  v.muted = true;
  v.playsInline = true;
  v.autoplay = true;
  v.addEventListener('loadeddata', () => { v.play().catch(() => {}); }, { once: true });
  box.append(v);
  return v;
}

async function renderShareStill() {
  const { w, h } = shapeSize(app.share.shape);
  const handle = app.tree?.handle || (app.page === 'home' ? '' : app.handle) || '';
  const canvas = clearPreview();
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  try {
    if (app.scene) {
      const src = app.scene.renderAt(w, h);
      const still = paintStill(src, w, h, { handle });
      ctx.drawImage(still, 0, 0);
      app.scene.resize();
    } else {
      const img = await loadImage(app.treeId ? `/card/${app.treeId}.png` : '/card/home.png');
      const s = Math.max(w / img.width, h / img.height);
      const iw = img.width * s, ih = img.height * s;
      ctx.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
      if (handle) {
        const fs = Math.round(w * 0.055);
        ctx.font = `700 ${fs}px "Bagel Fat One", system-ui, sans-serif`;
        ctx.fillStyle = '#fff';
        ctx.textBaseline = 'middle';
        ctx.fillText('@' + handle, Math.round(w * 0.05), h - Math.round(w * 0.07));
      }
    }
  } catch (e) {
    console.warn(e);
    toast('could not draw the picture. try again.');
  }
  app.share.blob = null;
  app.share.ext = 'png';
  app.share.video = false;
  $('#share-go').textContent = 'share';
  $('#share-save').textContent = 'save picture';
  $('#share-note').textContent = videoSupported()
    ? 'video is 6–8s. if your phone can\'t do it, you get the picture.'
    : 'this browser can\'t record video. the picture still works.';
}

function openShare() {
  if (app.page === 'sponsor') return;
  dialog('#sheet-share').open();
  renderShareStill();
}

function canvasBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(b => b ? resolve(b) : reject(new Error('no picture')), 'image/png');
  });
}

async function shareCurrent() {
  const canvas = $('.share-preview canvas');
  const handle = app.tree?.handle || app.handle || '';
  const url = app.treeId ? window.location.origin + '/' + app.treeId : window.location.origin + '/';
  const text = app.tree ? 'get on my tree' : 'your oomfs as ornaments';
  const busy = $('#share-go');
  busy.disabled = true;
  busy.textContent = 'a sec…';
  try {
    let blob = app.share.blob, ext = app.share.ext;
    if (!blob) {
      if (!canvas) throw new Error('nothing to share yet');
      blob = await canvasBlob(canvas);
      ext = 'png';
    }
    const file = new File([blob], `oomfmas-${handle || 'tree'}.${ext}`, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], text, url });
      revealCoffee();
    } else {
      download(blob, file.name);
      revealCoffee();
      toast('saved. go post it.', 4000);
    }
  } catch (e) {
    if (e?.name !== 'AbortError') toast('sharing failed. try the save button.');
  } finally {
    busy.disabled = false;
    busy.textContent = app.share.video ? 'share video' : 'share';
  }
}

async function saveCurrent() {
  const canvas = $('.share-preview canvas');
  const handle = app.tree?.handle || app.handle || '';
  try {
    const blob = app.share.blob || await canvasBlob(canvas);
    if (!blob) throw new Error('nothing to save');
    download(blob, `oomfmas-${handle || 'tree'}.${app.share.ext}`);
    revealCoffee();
    toast('saved.', 2600);
  } catch {
    toast('could not save it. try again.');
  }
}

function revealCoffee() {
  if (BOOT.coffee) $('#coffee-line').hidden = false;
}

async function makeVideo() {
  if (!app.scene) { toast('video needs the 3d tree.'); return; }
  const mime = videoSupported();
  if (!mime) {
    toast('this browser can\'t record video. saving the picture instead.');
    return;
  }
  if (app.busy) return;
  app.busy = true;
  const btn = $('#share-video');
  const stillBtn = $('#share-still');
  btn.disabled = true;
  stillBtn.disabled = true;
  const old = btn.textContent;
  btn.textContent = 'filming… 7s';
  $('#share-note').textContent = 'spinning it. don\'t close this.';
  try {
    const shape = app.share.shape === '1:1' ? '1:1' : '9:16';
    const size = shape === '1:1' ? { w: 720, h: 720 } : { w: 720, h: 1280 };
    const handle = app.tree?.handle || app.handle || 'you';
    const out = await recordVideo(app.scene.renderer.domElement, app.scene, {
      width: size.w, height: size.h, handle, shape,
    });
    app.scene.resize();
    if (!out) throw new Error('could not record');
    app.share.blob = out.blob;
    app.share.ext = out.ext;
    app.share.video = true;
    previewVideo(out.blob);
    $('#share-go').textContent = 'share video';
    $('#share-save').textContent = 'save video';
    $('#share-note').textContent = 'that\'s it. 7s. share it or save it.';
  } catch (e) {
    toast('video failed. the picture still works.');
    await renderShareStill();
  } finally {
    app.busy = false;
    btn.disabled = false;
    stillBtn.disabled = false;
    btn.textContent = old;
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ---------------------------------------------------------------- sponsor page

async function sponsorPage() {
  document.body.classList.add('sponsor-mode');
  $('#sponsor-page').hidden = false;
  for (const id of ['#scene', '#sky', '#store', '.bar', '#dock', '.foot', '#home', '#tree-head', '#banner']) {
    const el = $(id);
    if (el) el.hidden = true;
  }
  const price = (BOOT.sponsorPrice || '').trim();
  if (price) {
    const p = $('#sp-price');
    p.textContent = price;
    p.hidden = false;
  }
  const contact = (BOOT.sponsorContact || '').trim();
  if (contact) {
    const a = $('#sp-contact');
    a.href = contact;
    a.hidden = false;
    if (/^https?:/i.test(contact)) { a.target = '_blank'; a.rel = 'noopener'; }
  } else {
    $('#sp-no-contact').hidden = false;
  }

  try {
    const data = await api('/api/sponsors');
    const list = Array.isArray(data?.sponsors) ? data.sponsors : [];
    const box = $('#sp-presents');
    box.textContent = '';
    for (const spot of [2, 1, 3]) {
      const s = list.find(x => x.spot === spot);
      const card = document.createElement(s ? 'a' : 'div');
      card.className = 'sp-present' + (spot === 1 ? ' mid' : '');
      if (s) {
        card.href = s.link;
        card.target = '_blank';
        card.rel = 'sponsored noopener';
        card.style.setProperty('--ribbon', s.colour);
        const img = document.createElement('img');
        img.src = s.logo;
        img.alt = s.name + ' logo';
        card.append(img);
        const name = document.createElement('strong');
        name.textContent = s.name;
        const line = document.createElement('span');
        line.textContent = s.line || '';
        const tag = document.createElement('span');
        tag.className = 'taken';
        tag.textContent = 'sponsor';
        card.append(name, line, tag);
        card.addEventListener('click', () => countSponsor(spot, 'visit'));
      } else {
        const empty = document.createElement('div');
        empty.className = 'empty-logo';
        empty.textContent = 'logo?';
        const name = document.createElement('strong');
        name.textContent = 'your logo here';
        const line = document.createElement('span');
        line.textContent = 'this present is open.';
        const tag = document.createElement('span');
        tag.className = 'free';
        tag.textContent = 'open';
        card.append(empty, name, line, tag);
      }
      box.append(card);
    }
  } catch {
    $('#sp-presents').textContent = 'the presents are napping. try again in a bit.';
  }

  try {
    const stats = await api('/api/stats');
    const shown = [];
    if (stats.trees?.show) shown.push(['#stat-trees', stats.trees.value]);
    else $('#stat-trees').parentElement.hidden = true;
    if (stats.joins?.show) shown.push(['#stat-joins', stats.joins.value]);
    else $('#stat-joins').parentElement.hidden = true;
    if (stats.visits?.show) shown.push(['#stat-visits', stats.visits.value]);
    else $('#stat-visits').parentElement.hidden = true;
    for (const [sel, n] of shown) $(sel).textContent = Number(n).toLocaleString();
    $('#sp-stats').hidden = shown.length === 0;
  } catch { /* no numbers */ }
}

// ---------------------------------------------------------------- go

main().catch(e => {
  console.error(e);
  toast('something broke. reload and try again.', 6000);
});

// share sheet buttons (bound before main resolves is fine)
$('#share-go')?.addEventListener('click', shareCurrent);
$('#share-save')?.addEventListener('click', saveCurrent);
$('#share-video')?.addEventListener('click', makeVideo);
$('#share-still')?.addEventListener('click', renderShareStill);
$$('.seg button').forEach(b => b.addEventListener('click', () => {
  $$('.seg button').forEach(x => x.classList.remove('on'));
  b.classList.add('on');
  app.share.shape = b.dataset.shape;
  renderShareStill();
}));

// a quiet coffee line only shows up after someone saves a picture, and only if set
if (BOOT.coffee) {
  const link = $('#coffee-line-link');
  if (link) link.href = BOOT.coffee;
}
