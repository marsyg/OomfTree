// Stills and short videos of the tree. The visible canvas is re-rendered at the
// export size so the picture stays sharp instead of being an upscaled screenshot.

const DISPLAY = '"Bagel Fat One", Onest, system-ui, sans-serif';
const TEXT = 'Onest, system-ui, sans-serif';

export function paintStill(source, width, height, { handle, still = false } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(source, 0, 0, source.width, source.height, 0, 0, width, height);

  // a slightly darker foot so small white words stay readable on any sky
  const g = ctx.createLinearGradient(0, height * 0.82, 0, height);
  g.addColorStop(0, 'rgba(20,10,45,0)');
  g.addColorStop(1, 'rgba(20,10,45,.42)');
  ctx.fillStyle = g;
  ctx.fillRect(0, height * 0.82, width, height * 0.18);

  const pad = Math.round(width * 0.045);
  const fs = Math.round(width * (still ? 0.055 : 0.05));
  ctx.textBaseline = 'middle';
  if (handle) {
    ctx.font = `700 ${fs}px ${DISPLAY}`;
    ctx.fillStyle = 'rgba(255,255,255,.96)';
    ctx.fillText('@' + handle, pad, height - pad - fs * 0.35);
  }
  const site = 'oomfmas';
  ctx.font = `700 ${Math.round(fs * 0.72)}px ${TEXT}`;
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,.8)';
  ctx.fillText(site, width - pad, height - pad - fs * 0.35);
  ctx.textAlign = 'left';
  return canvas;
}

export function videoSupported() {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
  const types = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const type of types) {
    try { if (MediaRecorder.isTypeSupported(type)) return type; } catch { /* keep trying */ }
  }
  return null;
}

const wait = ms => new Promise(r => setTimeout(r, ms));

// Records the visible canvas in the requested shape for roughly seven seconds.
export async function recordVideo(sourceCanvas, scene, { width, height, handle, shape }) {
  const mime = videoSupported();
  if (!mime) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  const stream = canvas.captureStream(30);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
  const chunks = [];
  rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };

  let raf = 0;
  const t0 = performance.now();
  const draw = () => {
    raf = requestAnimationFrame(draw);
    // choreograph the yeet: ramp up over 0.8s (a detach wave, not a strobe),
    // then let friction and the settle ease do their work
    const el = (performance.now() - t0) / 1000;
    if (el < 0.8) scene.spin = 14 * (el / 0.8);
    // render at the export size with the same framing as stills — no crop
    const src = scene.renderAt(width, height);
    ctx.drawImage(src, 0, 0, width, height);
    const g = ctx.createLinearGradient(0, height * 0.82, 0, height);
    g.addColorStop(0, 'rgba(20,10,45,0)');
    g.addColorStop(1, 'rgba(20,10,45,.46)');
    ctx.fillStyle = g;
    ctx.fillRect(0, height * 0.82, width, height * 0.18);
    const pad = Math.round(width * 0.05);
    const fs = Math.round(width * 0.055);
    ctx.font = `700 ${fs}px ${DISPLAY}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,.96)';
    ctx.fillText('@' + handle, pad, height - pad - fs * 0.3);
    ctx.font = `700 ${Math.round(fs * 0.62)}px ${TEXT}`;
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.fillText('oomfmas', width - pad, height - pad - fs * 0.3);
    ctx.textAlign = 'left';
  };

  scene.spin = 0;
  rec.start(250);
  draw();
  // ~7s: ramp + detach wave, land in the snow, hold, hop back, settle front
  await wait(shape === '1:1' ? 6800 : 7000);
  rec.stop();
  cancelAnimationFrame(raf);
  await new Promise(resolve => { rec.onstop = resolve; });
  try { stream.getTracks().forEach(t => t.stop()); } catch { /* already stopped */ }
  if (!chunks.length) return null;
  const type = mime.split(';')[0];
  return { blob: new Blob(chunks, { type }), ext: type === 'video/mp4' ? 'mp4' : 'webm' };
}

export async function shareOrSave({ blob, file, text, url, fallbackDownload }) {
  if (blob && navigator.canShare) {
    try {
      const f = file || new File([blob], 'oomfmas.png', { type: blob.type });
      if (navigator.canShare({ files: [f] })) {
        await navigator.share({ files: [f], text, url });
        return 'shared';
      }
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  if (url && navigator.share && !blob) {
    try {
      await navigator.share({ text, url });
      return 'shared';
    } catch (e) {
      if (e?.name === 'AbortError') return 'cancelled';
    }
  }
  return fallbackDownload ? 'download' : 'none';
}

export function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
