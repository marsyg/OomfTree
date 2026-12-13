import * as THREE from 'three';
import { drawDemoFace } from './demo.js';

const CELL = 128, GRID = 16, SIZE = CELL * GRID, PER_PAGE = GRID * GRID;
const LETTER = ['#c8324a', '#2f8f83', '#3f6fdc', '#d4772a', '#8458c9', '#c94f84', '#207e63'];

function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

export class FaceAtlas {
  constructor() {
    this.pages = [];
    this.entries = new Map();
    this.members = [];
    this.queue = [];
    this.inflight = 0;
    this.onFace = null;
  }

  ensurePages(n) {
    const want = Math.max(1, Math.ceil(n / PER_PAGE));
    while (this.pages.length < want) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = SIZE;
      const ctx = canvas.getContext('2d');
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.anisotropy = 4;
      texture.needsUpdate = true;
      this.pages.push({ canvas, ctx, texture });
    }
  }

  setMembers(list) {
    this.members = list;
    list.forEach((m, i) => {
      let e = this.entries.get(m.key);
      if (!e) {
        e = { key: m.key, handle: m.handle, demo: m.demo, bitmap: null, loading: false, failedAt: 0, queued: false };
        this.entries.set(m.key, e);
      }
      e.handle = m.handle;
      e.demo = m.demo;
      e.index = i;
      e.page = Math.floor(i / PER_PAGE);
      e.cell = i % PER_PAGE;
    });
    this.ensurePages(list.length);
    this.redrawAll();
    this.loadMissing();
    return this.pages;
  }

  cellPos(e) {
    const col = e.cell % GRID, row = Math.floor(e.cell / GRID);
    return { x: col * CELL, y: row * CELL };
  }

  drawEntry(ctx, e, x, y) {
    const cx = x + CELL / 2, cy = y + CELL / 2, R = CELL / 2 - 1;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    if (e.demo != null) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(CELL / 200, CELL / 200);
      drawDemoFace(ctx, e.demo);
      ctx.restore();
    } else if (e.bitmap) {
      ctx.fillStyle = '#211a36'; ctx.fillRect(x, y, CELL, CELL);
      const b = e.bitmap;
      const s = Math.max(CELL / b.width, CELL / b.height);
      const w = b.width * s, h = b.height * s;
      ctx.drawImage(b, cx - w / 2, cy - h / 2, w, h);
    } else {
      ctx.fillStyle = LETTER[hashStr(e.handle) % LETTER.length];
      ctx.fillRect(x, y, CELL, CELL);
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${CELL * 0.56}px "Bagel Fat One", system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText((e.handle[0] || '?').toUpperCase(), cx, cy + CELL * 0.03);
    }
    // a faint inner edge keeps the face from bleeding into the rim
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, R - 1.5, 0, Math.PI * 2); ctx.stroke();
    ctx.restore();
  }

  redrawAll() {
    for (const page of this.pages) {
      page.ctx.clearRect(0, 0, SIZE, SIZE);
      page.texture.needsUpdate = true;
    }
    for (const e of this.members) {
      const entry = this.entries.get(e.key);
      if (!entry) continue;
      const { x, y } = this.cellPos(entry);
      const page = this.pages[entry.page];
      if (page) this.drawEntry(page.ctx, entry, x, y);
    }
    for (const page of this.pages) page.texture.needsUpdate = true;
  }

  redrawCell(e) {
    const page = this.pages[e.page];
    if (!page) return;
    const { x, y } = this.cellPos(e);
    page.ctx.clearRect(x, y, CELL, CELL);
    this.drawEntry(page.ctx, e, x, y);
    page.texture.needsUpdate = true;
    if (this.onFace) this.onFace(e);
  }

  loadMissing() {
    for (const m of this.members) {
      const e = this.entries.get(m.key);
      if (!e || e.demo != null || e.bitmap || e.loading || e.queued) continue;
      if (e.failedAt && Date.now() - e.failedAt < 120_000) continue;
      e.queued = true;
      this.queue.push(e);
    }
    this.pump();
  }

  retry() {
    for (const e of this.entries.values()) if (e.failedAt && Date.now() - e.failedAt > 120_000) e.failedAt = 0;
    this.loadMissing();
  }

  pump() {
    while (this.inflight < 6 && this.queue.length) {
      const e = this.queue.shift();
      if (!e || e.bitmap || e.demo != null) { if (e) e.queued = false; continue; }
      e.loading = true; e.queued = false; this.inflight++;
      fetch('/face/' + encodeURIComponent(e.handle), { credentials: 'same-origin' })
        .then(r => { if (!r.ok) throw new Error('no face'); return r.blob(); })
        .then(b => createImageBitmap(b))
        .then(bmp => {
          e.bitmap = bmp;
          this.redrawCell(e);
        })
        .catch(() => { e.failedAt = Date.now(); })
        .finally(() => {
          e.loading = false; this.inflight--;
          if (e.index != null) this.redrawCell(e);
          this.pump();
        });
    }
  }
}
