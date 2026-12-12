# Restaurant demo engine

One codebase, many restaurant demos. Each prospect is a folder in `clients/` holding a config file, a logo and photos.
The shared template turns it into a scroll-animated site with the client's colours, fonts, menu, ordering tray and map:

- **Scroll video**: the hero and the "anatomy" turntable scrub through a real video of the burger as you scroll (Apple-style image sequence)
- **Photography**: menu cards, "evidence" polaroids and a full-size close-up viewer, plus a build-your-own with a printed order ticket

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
  sections/render.ts  ← page sections generated from the config
  motion.ts           ← GSAP ScrollTrigger + Lenis choreography
  menu.ts, builder.ts ← order tray, photo viewer, build-your-own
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
| Photos | `photo: photo('id')` for the restaurant's own, `stock('id')` + `photoCredit` for a labelled stand-in |
| Build-your-own | `menu.builder` (base + priced options) |
| Ordering | `ordering.mode: 'call' \| 'whatsapp'` |
| Logo | `assets/logo.svg` (inlined, so it can use the page fonts) |
| Scroll video | `sequence` (frames from `npm run frames`), `anatomy.callouts[].y` to aim the labels |
| One item in 3D | `showcase` + `'showcase'` in `sections` (see below) |

Items without a photo get a styled monogram tile, so a demo never shows an empty image box. Stand-in stock photos show a small "Stand-in photo" label; list their sources in `assets/stock/CREDITS.md`.

## 3D showcase (one menu item)

A section where visitors turn, zoom and inspect one signature item, with pinned labels. On a phone, **See it on your table** opens it life-size in the room (Android Scene Viewer, iPhone Quick Look). It uses Google's `<model-viewer>`, which only loads when the section is near (about 290 KB gzipped), so the rest of the page stays light.

1. **Scan the real item.** Use Polycam or Scaniverse on a phone (an iPhone Pro with LiDAR is best). Put it on a plain table in soft, even light and walk slowly around it twice: once at table height, once from above. Export as GLB.
2. **Clean it up:** `npm run glb -- scan.glb clients/<slug>/assets/3d/item.glb 0.13`. The last number is the item's real width in metres, so AR shows it life-size. The script sits it on the floor, makes it unlit (the scan already has its lighting baked in), cuts it to 120k triangles at most and converts textures to WebP. Aim for under 3 MB.
3. **Add it to the config:** `import model from './assets/3d/item.glb?url'`, then fill `showcase: { item, model, kicker, title, hotspots, credit? }` and add `'showcase'` to `sections`. The item's menu card gets a "3D" button that jumps to the section.
4. **Place the labels:** open the demo with `?hotspots` and click the model where a label should go. Each click logs a ready-to-paste `{ pos, normal, … }` line in the console (and copies it). Phones show numbered pins that match the card's numbered list, so keep it to four or five labels.

If you use someone else's model, check its licence allows commercial use, fill `credit`, and list it in `assets/3d/CREDITS.md`.

## Before you send a demo

- Open it with `?review` and confirm or remove everything outlined in red
- Set `demo.by` / `demo.contact` (your studio name and email) in the config
- Replace any stand-in video with the client's own burger (AI-VIDEO.md), and remove its `credit`
- Replace stand-in photos with the restaurant's own where you can
- Replace a stand-in 3D scan with a scan of their own item, and update its `credit`
- Check on a real phone: phones get lighter video frames
- Keep the "Concept demo" ribbon and footer note. It's honest, and it's your call-to-action

## Dev tools

- Add `?review` to any demo URL to outline every guessed field and stand-in photo.
- Add `?hotspots` and click the 3D model to get label coordinates for `showcase.hotspots`.
