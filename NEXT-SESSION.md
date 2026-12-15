# next session — everything still to fix

handoff note. last commit is `9bb2e61`; everything below is on top of it and **uncommitted**:

```
 M public/style.css
 M src/app.js
 M src/export.js
 M src/geo.js
 M src/ornament.js
 M src/scene.js
?? docs/            (architecture.html / .svg / .md — regenerated)
?? scripts/diagram.mjs
?? shots/           (verifier screenshots, do not commit)
```

`public/app.js` is gitignored — rebuild it, never commit it.

## run it

```powershell
& "C:\Users\Anas Ejaz\.bun\bin\bun.exe" build src/app.js --outfile public/app.js --minify --target browser
$c = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { Stop-Process -Id $c.OwningProcess -Force }
node server.js
node --test
```

test tree: `http://localhost:3000/maaztest1-f9a71a2b`, owner key `nbZZh-oqUFrXN3B39Hm7LSvd`.

manual stepping for screenshots:

```js
const s = window.__oomf.scene;
cancelAnimationFrame(s.raf); s.running = false;
for (let i = 0; i < 700; i++) s.update(1/60);
s.renderer.render(s.scene, s.camera);
```

## where it stands

structure is done and verified: 47–49 draw calls, 0 face-disc overlaps at 30/150/300, hard swipe detaches → lands → hops back, 16/16 API tests. the gap left is **detail**, not structure. current numbers:

| thing | current value | file |
| --- | --- | --- |
| face size | `0.5 + 1.95/√(n+6)`, minus `0.00072·(n−100)` past 100 → 0.62 @150, 0.467 @300 | `src/scene.js:599` |
| crown | `CROWN_Y = H−2.8`, `CROWN_HALF 1.4`, `CROWN_R 2.0`, chord 0.7 | `src/scene.js:25-30` |
| camera | fov 27, portrait `pad 1.26 / lookY 4.1`; wide `1.4 / −1.4 / 4.55`; mid `1.34 / −0.7 / 4.35` | `src/scene.js:863-869` |
| face disc | `FACE_RING 1.24`, `FACE_FIT = 1.24/(0.985·1.45)` | `src/scene.js:35` |
| detach | `|spin| > 8.5`, `kickHard()` 21 | `src/scene.js` |

---

## P0 — the three that make it look like the concept image

### 1. boughs still read as a smooth lampshade / wedding cake
tiers are clean sine-wave skirts. at phone size: no needle clumps, no chunky branch tips — just smooth green bands with white dashes under each rim that look like teeth.

- `buildTier()` in `src/geo.js` — raise lobe amplitude, darken the core, **move the snow clumps on top of the rim instead of hanging under it** and make them bigger/puffier.
- try `flatShading: true` on the tier matcap material (one flag, zero cost) and compare side by side; if it looks faceted-cheap, revert and go lobes-only.
- optional cheap win: 3–4 foreground branch tips (merged into one geometry) poking out of the bottom skirt toward camera.

done when: at 390px wide you can tell there are branches, not stacked cones.

### 2. faces are still stickers, just nicer stickers
dome/glint/fresnel in the face shader is correct math but **invisible at phone size**. the concept image's bauble read comes from geometry cues, not specular.

- paint into the face quad in the shader (`src/scene.js`, the face fragment shader around the `FACE_RING` / `cellUv` remap):
  - ribbed gold cap in the band between disc edge (`d = 1.0`) and quad edge (`d = 1.24`)
  - thin wire loop above the cap
  - stronger offset drop shadow on the backing ring (down-right, not symmetric)
  - slight outward bottom tilt so the disc hangs instead of lying flat on the cone
- shader-only: no new draw calls, no new geometry.

done when: a 40px face still reads as a hanging bauble, not a pinned sticker.

### 3. at 300 faces the tree disappears
0 overlaps but visually it's a confetti wall with a bare green tip above the crown. silhouette only survives at the top.

- taper harder past ~150 (`src/scene.js:599`): target **~0.40 at 300** instead of 0.467, keep ≥0 at 150 unchanged so 150-face trees don't regress.
- deliberately leave the top band above the crown greener — pull `yHi` down a touch or thin the last row — so lights stay visible there.
- re-measure `discOverlaps` at 150/300 after the change (must stay 0).

---

## P1 — composition & grounding

4. **desktop framing** — tree is small and right-weighted, ~40% empty sky on the left, island's bottom edge near the frame edge. `pad 1.4 → ~1.28`, `shiftX −1.4 → ~−1.55`.
5. **phone home** — headline's second line runs into the star's left point. shrink the H1 a notch (`public/style.css`).
6. **sky banding** — visible horizontal strata (dark blue → peach → lavender) and the sun glow crops as a white blob at the top edge on desktop. more gradient stops / slight dither, sun smaller and lower.
7. **warm light pool** — one additive radial-gradient plane on the snow under the tree (1 draw call). this is the concept image's coziest cue and we have nothing there. also brighten the island edge so it stops reading as a grey plinth.

---

## P1 — exports (nobody has actually watched these)

8. still + video footer gains the count: `@handle · N oomfs on it · oomfmas` (`src/export.js`).
9. **record one real video** and extract frames at 0/2/4/6s. judge the yeet ring visually, then adjust landing bias / prop angle from evidence. current: prop `−0.8…−0.55` rad, front-biased. still unverified since `renderAt` + spin ramp went in.
10. **OG card** (`card.js` at repo root, preview via `scripts/cards.mjs` → `test-card-real.png`) — still the old flat SVG silhouette, so the link preview promises a poster the page doesn't match. redraw to the skirt-tier silhouette. server-side only, zero live-scene risk.
11. verify `scene.resize()` restore after recording doesn't leave the live canvas at export size.

---

## P2 — phone UX leftovers

12. **joined dock is ~196px (~23% of screen)** — biggest generic-SaaS tell left. hide the hint once joined, tighten the foot row, and move the live-join banner to a small pill top-center under the title.
13. **idle sway too big** — measured ±0.22 rad; front rings visibly drift. halve it.
14. **real device pass** — every perf number so far is emulated. run once on an actual mid-range Android: draw calls + frame time, then write the budget line into `README.md`.
15. crown faces are *smaller* than body faces on a 9-face tree (0.56 vs 1.0 world units) — owner's row reads as decoration, not pride of place. `topSizeFor()` floor.

---

## known nits, accepted for now

- backing rings still touch at 150–300 (photos never overlap, only the gold rings).
- at 300 the tip above the crown is bare green — inherent to filling bottom-up.

---

## blocked on you (nothing can be built until given)

- **coffee link** (`COFFEE_URL`) — footer link + quiet line after saving stay hidden while empty.
- **sponsor contact** — the one contact button on `/sponsor`.
- **sponsor price** — the offer block on `/sponsor`.

all three are hidden, not faked, until supplied. never invent numbers or logos.

## also still blocked

- image generation: all four image models return "balance is empty", so no concept art from inside the tool.

---

## guardrails — do not break these while fixing the above

- ≤ ~55 draw calls; shader/merged-geometry changes only, no per-face meshes.
- 0 face-disc overlaps at 300 (measure, don't eyeball).
- `node --test` green (16 tests).
- screenshots at 0 / 1 / 5 / 30 / 150 / 300 on phone (390×844) **and** desktop.
- no auto-spin, no popups, no autoplay sound, presents never cover faces / join button / tree.
- reduced motion + keyboard + 44px targets stay intact.
