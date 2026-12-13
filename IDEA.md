# oomfmas (working name)

A 3D christmas tree where your oomfs' faces are the ornaments. Spin it too fast and they fly off into the snow, then climb back up.

## What oomfstree gets wrong (checked 2026-12-13)
- Links show a grey placeholder box on X: twitter:card is "summary" and there is no og:image.
- Faces are saved as tiny 72x72 JPEGs when someone joins. They survive, but look blurry when big or in a saved image. No big-tree problem (an earlier note here said otherwise, that was wrong).
- On a phone "create link" is about 1200px down, and the "how it works" popup covers the tree.
- Flat tree, nothing to do after adding yourself, no reason to come back.

## The better version
1. Type your @, get a tree. Customise after, not before.
2. Drag to spin. Ornaments swing out; past a certain speed they fly off, land in the snow, and climb back.
3. The X link preview is a big picture of that tree with the real faces.
4. Add a secret note with your face. Only the tree's owner can read it, from Dec 25. (Color My Tree uses sealed messages that open at Christmas.)
5. After you join a tree: one tap makes yours, with that friend already on it. This is the loop that spreads it.
6. Save a picture or a short mp4 of the spin, to post on X.
7. No login. The owner's key stays in their browser.

Copy warning: never write "hang yourself" / "hang me". Say "get on my tree".

## Code status: NOT runnable yet
Written, never run or tested:
- server.js: trees, joining, removing, sealed notes, face lookup and caching, rate limits (node:sqlite)
- card.js: draws the X preview picture
- looks.js: sky, tree, light and topper options
- fonts/, public/f/: Bagel Fat One and Onest (both from Google Fonts' OFL folder)

Missing:
- public/index.html, public/style.css
- src/app.js: the 3D tree (three.js), spin and fly-off, all screens, image/mp4 export. `npm run build` turns it into public/app.js
- tests, hosting, domain
The server reads the public files on start, so it will not start until they exist.

Face lookup: vxtwitter worked for NASA; fxtwitter was hit and miss (worked for elonmusk, 404 for NASA); unavatar is the last resort.

Hosting needs Node 22.13+ and a disk that persists (DB_PATH). Set PUBLIC_URL, and TRUST_PROXY=1 only behind a proxy.

Launch before about Dec 18 so trees have time to fill up before Christmas.
