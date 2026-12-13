Build "oomfmas" (working name) in this folder: a 3D christmas tree where your X followers' profile pictures are the ornaments. It grows as people join. Spin it too fast and everyone flies off into the snow, then climbs back up.

It has to be live by Dec 18, 2026, and spread on X through links and short videos. Most people will open it on a phone, from a link in their timeline. A stranger should understand it in three seconds, and it must not look like oomfstree.com (flat tree, dark page, gold buttons, fancy serif).

## Start here

Read IDEA.md, server.js, card.js and looks.js first. They are a first draft that has only had a syntax check, so test them and change anything that doesn't fit this prompt. This prompt wins over IDEA.md. The server won't start until public/index.html, public/style.css and public/app.js exist.

Keep the stack: Node 22.13+, node:sqlite, three.js, plain JS bundled with `npm run build`. No framework, no login.

## Step 1: the spin, then stop

Build only the 3D tree, with about 25 made-up faces (simple drawn ones, not real people), and make it fun to play with:

- Drag or swipe to spin, with momentum. Left alone, it sways gently so the faces stay in view.
- Ornaments have weight: they lag, swing outward as speed rises, and settle with a little bounce.
- Past a certain speed they tear off one by one, fly along their real direction, bounce and land in the snow face up. When the tree slows, they hop back to their own spots.
- One good hard swipe on a phone should be enough to set it off. A normal drag never should.
- Tapping a face shows that person's @ and a link to their X profile.

The tree should look full and soft, like a toy you want to touch: thick layered branches, some snow, glowing lights, a bright dusk sky. Faces are the most important thing on screen, so keep them large, sharp and facing outward.

Show me this running and wait for my OK. If the spin isn't fun, nothing else matters, so fix that before going on.

## Step 2: the product

**Make a tree.** The first screen is a live tree you can already spin, one field for your @, and one button. Making a tree takes one step. Changing the sky, tree colour, lights and topper comes after, with the tree updating as you tap.

**Join a tree.** The shared link opens straight to that person's tree, filling the phone screen, with one obvious button: "get on the tree". Type your @, see your face, tap once, and watch yourself drop onto the tree. Someone else joining while you watch should drop on live too.

**It grows.** A few people make a small tree, and it gains a new tier, with an animation, as more join. 5, 30 and 150 people should look clearly different, and all look good. Allow up to 300.

**Top row.** The owner picks up to 5 people for the spots right under the star. Those faces are bigger and have a gold rim. Empty top spots stay visible, so people see there's something to get.

**Get your own.** Right after joining, offer one tap to make your own tree, with that friend already on it. This is how it spreads, so make it the main thing on that screen.

**You're on 23 trees.** Show how many trees an @ is on. Show only the number, never which trees, because links are only meant for people who were given them.

**Who's here.** Below the tree, a list of everyone with face, @ and when they joined, newest first.

**Removing.** Anyone can remove themselves from the browser they joined with. The owner can remove anyone, and that @ can't rejoin that tree. The owner's key stays in their browser, so also give them a private link to manage the tree from another device, and say clearly not to share it.

## Step 3: what people post

- **Link picture:** every tree link shows a 1200x630 picture on X with the real faces, the owner's @ and how many people are on it. Use `summary_large_image`. X keeps old pictures for a while, so change the shared link's query as the tree fills.
- **Video:** one button makes a 6 to 8 second mp4: faces on the tree, spin up, everyone flies off, they climb back. Offer tall 9:16 and square 1:1, with the owner's @ and the site address small at the bottom. If a browser can't make an mp4, offer the picture instead of a file X won't accept.
- **Picture:** save a sharp still in the same two shapes.
- On phones, use the share sheet with the file attached. Otherwise download it.

## Step 4: sponsors and coffee

**Sponsor presents.** Companies sponsor the wrapped presents under the tree. There are 3 spots, the same on every tree: one big present in the middle and two smaller ones. Each is a real 3D gift box in the company's colour with its logo on the front.

- Tapping a present opens a small card: logo, company name, one short line, a "visit" button, and the word "sponsor" in plain sight. It never opens the company's site straight away, because people will tap by accident while spinning.
- When everyone flies off, they can bounce off the presents. That makes the spots worth looking at.
- An empty spot is a plain present with a "your logo here" tag. Tapping it opens the sponsor page.
- Presents never cover faces or the join button, and never move the tree off screen. No popups, banners or autoplay sound.
- Sponsors stay out of the link picture and off the top row. In saved videos and pictures the presents are plain, so people aren't posting an ad without choosing to.

**Sponsor page** at /sponsor: a live look at the presents, what a company gets, the price, and one contact button. Show real numbers for trees, joins and sponsor visits from our own database, and hide any number until it's worth showing. Never invent numbers or logos.

**Setup.** Sponsors live in one sponsors.json file: name, logo file, colour, line, link, spot, start and end date. A spot empties itself when its end date passes. Logos are files I add, never uploads from the public. Links must be https, open in a new tab, and use rel="sponsored noopener". Count card opens and visits per sponsor as plain daily totals, with no personal data and no outside trackers.

**Buy me a coffee.** One small "buy me a coffee" link in the page footer, and once more as a quiet line after someone saves their video. Never before joining, never a popup. The link comes from a COFFEE_URL setting, and is hidden if that's empty.

All payments happen outside the site. Don't build checkout or collect card details. Ask me for the coffee link, the sponsor contact and the price. Until I give them, hide the coffee link and the price.

## Look and words

- The tree is the page. Controls sit at the bottom within thumb reach, and nothing covers the tree on load.
- Use the Bagel Fat One and Onest fonts already in the project.
- Text is lowercase, short and casual, like a friend texting. No marketing lines.
- Never write "hang yourself", "hang me" or anything close. Say "get on my tree".
- No visitor counter, testimonials or "how it works" popup.

## Must hold up

- Faces: X has no free picture API. The draft tries vxtwitter, then fxtwitter, then unavatar, and saves each face once. Test this with real accounts. If every source fails, use a coloured ornament with their first letter, never a broken image, and try again later.
- Anyone can type any @, because there's no login. Never say or suggest that a person is verified.
- Validate everything on the server, escape every name, and limit how often one visitor can make trees, join or look up faces. A similar site was attacked because it had no limits.
- Runs smoothly with 150 faces on a mid-range phone. Pause when the tab is hidden.
- Respect reduced motion, make every control work by keyboard with a clear label, keep tap targets at least 44px, and keep text readable on every sky colour.
- If 3D isn't available, show the tree's picture, and joining still works.

## Not now

X sign-in, follower data, "who didn't show up", leaderboards, explore page, random trees, other tree shapes, QR codes, and secret notes. The draft server already has notes: leave them out of the screens.

## Done means

- Automated tests cover making, joining, duplicates, removing, the top row, the owner key, limits, bad input, and sponsor spots starting and ending on their dates.
- You ran the whole thing in a real browser at phone and desktop size: make a tree, join from a second browser session, set the top row, spin until they fly off, save a video and play it back, open a sponsor present. Look at trees with 0, 1, 5, 30, 150 and 300 people.
- You opened the link picture and checked it's readable at the size X shows it.
- There's a Dockerfile and a short README with the settings, where the database lives and how to back it up.
- Tell me plainly what you tested, what you couldn't, and what still worries you.

Ask me before buying or registering anything, creating accounts, deploying, or posting anything.
