# The laughing moon

My portfolio. *Chandra* is moon and *hāsa* is laughter, so the site is a moon you tickle awake, fall onto and explore as a hare.

**[Visit it](https://personal-portfolio-beta-three-45.vercel.app)** or [read the plain version](https://personal-portfolio-beta-three-45.vercel.app/#plain).

![The sleeping moon on the front page](public/og.jpg)

Each project is a place on the moon with something to play with, and most of them really work:

- **The Parliament of Lanterns** runs a small Raft cluster in the page. Blow out the leader and watch the others vote.
- **The Hungry Table** is the dining philosophers, with hares. One rule deadlocks them, another can't.
- **The Tremor Station** draws the page's own frame times.
- **The Bell That Must Ring** raises the alarm when things go quiet.

There are also seven lost files to bring home. Don't step on the nose.

## Changing the content

Go to `/admin` on the site. It has forms for every word, picture, colour and place, with a live preview, and publishing makes one commit to this repository. You need a GitHub key for this repository, and the portal walks you through making one. The key stays in your browser. Without a key, the portal can look but not publish.

Everything it edits is in [`content/content.json`](content/content.json).

## Running it

Needs Node 22.18 or newer.

```bash
npm install
npm run dev      # the site, and the portal at /admin/
npm test         # the simulations, the content file, and safe HTML
npm run build
```

## How it's made

- **The print look** ([`src/world/ink.ts`](src/world/ink.ts)): everything is drawn in six flat inks. Shadows are engraved lines that stay evenly spaced on screen at any distance, and outlines are printed slightly out of register. Changing the inks reprints the whole world.
- **The moon** ([`src/world/planet.ts`](src/world/planet.ts)): one height function shapes the ground, and the hare walks on that same function. The face is drawn in the shader, so it can blink, watch you and laugh.
- **The places** ([`src/world/places.ts`](src/world/places.ts)): built from simple shapes in code. There are no model files, and no audio files either: every sound is synthesised.
- **The plain version** ([`src/plain.ts`](src/plain.ts)): the same content as a normal page, built into the HTML. It's there for screen readers, search engines and anyone in a hurry, and it's what you get without WebGL or JavaScript.

Three.js draws the moon, React runs the portal, and Vite builds both.
