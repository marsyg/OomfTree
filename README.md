# oomfmas

a christmas tree whose ornaments are x profile pictures. type an @, your face drops onto the tree, and the whole thing spins when you drag it. one hard swipe and everyone flies off, lands face-up in the snow, then hops back on.

made to work on a phone first. no sign in, no x api key, no followers.

## run it

```sh
npm install
npm run build      # bundles src/app.js into public/app.js
npm start          # http://localhost:3000
```

needs node 22.13+ (uses the built-in `node:sqlite`). `npm run build` uses bun. if you don't have bun, any esbuild/bun-compatible bundler pointed at `src/app.js` works.

```sh
npm test           # node --test, runs the api tests against a throwaway db
```

## how it works

- `server.js` — http server, sqlite, joins/removes/bans, top row, face cache, sponsor renders and the share card.
- `looks.js` — shared palettes so the page and the share picture match.
- `card.js` — draws the 1200x630 link picture with `@resvg/resvg-js`.
- `src/` — the 3D tree (three.js), ornaments, spin/physics, exports.
- `public/` — html, css, fonts, built bundle.

### faces

there's no free x api for avatars. the server tries a couple of public mirrors, saves the first picture it gets in sqlite, and serves it from `/face/:handle` after that. if every mirror fails the tree shows a letter instead and retries later. nothing here proves anyone owns a handle.

### keys

- the owner key goes in the url fragment (`/tree-id#k=…`) and in `localStorage`, so it never reaches server logs.
- members get a separate key when they join, also only on their device.
- the server stores sha-256 hashes, never the keys themselves.

the owner can remove (ban) someone from their tree. people can remove themselves. both need the right key.

### limits

- 300 faces per tree, 5 in the gold top row.
- tiers grow at 5 / 12 / 30 / 60 people.
- joins, tree creation, views and sponsor clicks are rate limited per ip.
- handles must look like an x username (1–15 of `a-z0-9_`), max 15.

## settings

all optional, read from the environment at start.

| variable | default | what it does |
| --- | --- | --- |
| `PORT` | `3000` | port to listen on |
| `DB_PATH` | `data/trees.db` | sqlite file |
| `SPONSORS_PATH` | `sponsors.json` | sponsor list |
| `PUBLIC_URL` | request host | absolute url used in share tags and the card |
| `TRUST_PROXY` | off | set `1` behind a proxy so `x-forwarded-proto`/`for` are used |
| `COFFEE_URL` | empty | a https link. the coffee line is hidden while empty |
| `SPONSOR_PRICE` | empty | shown on `/sponsor` when set |
| `SPONSOR_CONTACT` | empty | https or mailto link for the sponsor button |
| `NODE_ENV` | dev | `production` caches files; anything else re-reads them per request |

set `PUBLIC_URL` in production. share cards and previews need absolute urls.

## database

one file, sqlite in wal mode. tables: `trees`, `oomfs`, `faces`, `events`. the schema is created on first start.

backup while running:

```sh
sqlite3 data/trees.db ".backup 'backup.db'"
```

or stop the server and copy `data/trees.db` (plus `-wal` if it wasn't checkpointed).

`events` only stores daily totals per sponsor and kind (`open`, `visit`). no ip, no user agent, no per-person rows.

## sponsors

copy `sponsors.example.json` to `sponsors.json`, drop logos in `public/sponsors/`, and fill in:

```json
{
  "name": "your company",
  "logo": "your-logo.png",
  "colour": "#2f8f83",
  "line": "one short line",
  "link": "https://example.com",
  "spot": 1,
  "start": "2026-12-14",
  "end": "2026-12-25"
}
```

- spots are `1` (big, centre), `2` and `3` (small, sides). one sponsor per spot.
- `link` must be https. logos must be a plain file name under `public/sponsors/`.
- dates are inclusive and compared in utc. expired sponsors stop showing, and their old click totals stay in the db.
- `COFFEE_URL`, `SPONSOR_PRICE` and `SPONSOR_CONTACT` start empty on purpose. the coffee link stays hidden and `/sponsor` hides the numbers until they're worth showing.

## docker

```sh
docker build -t oomfmas .
docker run -p 3000:3000 \
  -e PUBLIC_URL=https://your.site \
  -v oomfmas-data:/data \
  oomfmas
```

the image stores the db in `/data` (`DB_PATH=/data/trees.db`) and reads sponsors from `/data/sponsors.json`. logos still live in `public/sponsors/` inside the image, so rebuild after adding one, or mount that folder too.

## notes

- the link picture is redrawn when faces change. it is cached briefly, so a brand new tree can show the old count for up to a minute.
- the video download is made in the browser from a few seconds of the live tree. iphone safari may only offer webm or the still picture; both still work.
- if webgl is unavailable the page shows a picture of the tree and joining still works.
