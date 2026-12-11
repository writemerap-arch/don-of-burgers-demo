# Restaurant demo engine

One codebase, many restaurant demos. Each prospect is a folder in `clients/` holding a config file, a logo and photos.
The shared template turns it into a scroll-animated site with the client's colours, fonts, menu, ordering tray and map:

- **Scroll video**: the hero and the "anatomy" turntable scrub through a real video of the burger as you scroll (Apple-style image sequence)
- **3D**: an inspector (spin and explode any burger), a build-your-own burger, and rendered thumbnails for items with no photo yet

```
clients/
  _template/          ← copied by `npm run new-client`
  don-of-burgers/     ← first demo (Gujrat)
    config.ts         ← everything client-specific lives here
    research.md       ← sources + what to confirm with the owner
    assets/logo.svg, mascot.svg, photos/*.jpg
    assets/sequence/  ← scroll-video frames (made by `npm run frames`)
src/
  themes/index.ts     ← design packs: mafia-street, fine-dining, fresh-cafe
  sequence.ts         ← frame loader + canvas scrubber for the scroll video
  three/              ← procedural 3D burger engine (textures generated in code, no 3D assets needed)
  sections/render.ts  ← page sections generated from the config
  motion.ts           ← GSAP ScrollTrigger + Lenis choreography
  menu.ts, builder.ts ← order tray, 3D inspector, build-your-own
```

## Everyday commands

```bash
npm install
```

```bash
npm run dev
```

Runs the default client (Don of Burgers) at http://localhost:5173. Add `?review` to the URL to outline every guessed field.

```bash
CLIENT=some-client npm run dev
```

```bash
npm run new-client -- "Joe's Smash House" --theme fresh-cafe
```

```bash
npm run frames -- some-client clip.mp4
```

Turns a short burger video into scroll frames. See **AI-VIDEO.md** for how to film the clip or generate it with AI from the client's photo.

```bash
npm run build:all
```

`build:all` builds every client into `dist/<slug>/`. Deploy the `dist` folder to Vercel or Netlify and each demo lives at `yourdomain.com/<slug>/`.
There's deliberately no index page, so prospects can't browse each other's demos. Every page also has `noindex`, and `robots.txt` blocks crawlers.

## What a config controls

| Want to change | Edit |
|---|---|
| Colours | `theme` (pick a pack) + `themeOverrides` (any colour) |
| Fonts / overall feel | the theme pack in `src/themes/index.ts` |
| Sections and their order | `sections: [...]` |
| Menu | `menu.categories`: `layout: 'cards'` for hero items, `'list'` for price lists |
| 3D model of a burger | `build: ['bun-bottom', 'sauce:bbq', 'beef', 'cheese', 'bun-top']` (bottom → top) |
| Build-your-own | `menu.builder` (base + priced options) |
| Ordering | `ordering.mode: 'call' \| 'whatsapp'` |
| Logo | `assets/logo.svg` (inlined, so it can use the page fonts) |
| Scroll video | `sequence` (frames from `npm run frames`), `anatomy.callouts[].y` to aim the labels |

Layers available: `bun-bottom, bun-top, beef, chicken, cheese, lettuce, tomato, onion, onion-ring, jalapeno, pickle, mushroom, nachos, sauce:<bbq|mayo|garlic|spicy|dynamite|cheese|italian|ketchup|special|#hex>`.

Items with a `build` but no photo get a 3D render in place of a photo, so a demo never shows an empty image box.

## Before you send a demo

- Open it with `?review` and confirm or remove everything outlined in red
- Set `demo.by` / `demo.contact` (your studio name and email) in the config
- Replace any stand-in video with the client's own burger (AI-VIDEO.md), and remove its `credit`
- Check on a real phone: phones get lighter video frames, smaller textures and no ambient occlusion
- Keep the "Concept demo" ribbon and footer note. It's honest, and it's your call-to-action

## Dev tools

- `http://localhost:5173/lab.html` renders every 3D ingredient and the first few burgers side by side, for tuning the look in `src/three/`. It's dev-only and not included in builds.
