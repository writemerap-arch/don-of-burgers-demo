# Restaurant demo engine

One codebase, many restaurant demos. Each prospect is a folder in `clients/` holding a config file, a logo and photos.
The shared template turns it into a scroll-animated site with the client's colours, fonts, menu, ordering tray and map:

- **Scroll video**: the hero and the "anatomy" turntable scrub through a real video of the burger as you scroll (Apple-style image sequence)
- **Coded films** (Randy's): each burger is modelled in code and ray-traced in Blender, then used for the hero loop, the scroll film, the 3D section and a looping clip on every burger card
- **Photography**: menu cards, "evidence" polaroids and a full-size close-up viewer, plus a build-your-own with a printed order ticket

```
clients/
  _template/          ← copied by `npm run new-client`
  randys/             ← Randy's (sample details; was Don of Burgers, then Doctor of Burgers)
    config.ts         ← everything client-specific lives here
    research.md       ← sources + what to confirm with the owner
    assets/logo.svg, mascot.svg, photos/*.jpg
    assets/sequence/  ← scroll-video frames (made by `npm run frames`)
src/
  themes/index.ts     ← design packs: mafia-street, fine-dining, fresh-cafe
  sequence.ts         ← frame loader + canvas scrubber for the scroll video
  sections/render.ts  ← page sections generated from the config
  motion.ts           ← GSAP ScrollTrigger + Lenis choreography
  menu.ts, builder.ts ← photo viewer, build-your-own
  shop/               ← pricing engine, order lifecycle, backends (demo + live PHP)
  order/              ← customer ordering: item sheet, cart, checkout, order tracking
  admin/              ← the restaurant's admin at /<slug>/admin/ (orders + content)
admin/index.html      ← admin page entry
server/api/           ← live server for Hostinger: PHP + MySQL, prices and permissions decided here
tests/                ← pricing, PHP parity, server and browser tests
```

## Online ordering and the admin

Every demo with a `shop` section in its config takes orders: customers pick options, see the full bill
(delivery, minimum order, promo, tax), and pay cash on delivery or by JazzCash/Easypaisa with a transaction ID.
The restaurant runs it from **`/<slug>/admin/`**:

- **Orders:** live board that rings on new orders; accept with a time, send out with a rider, record the cash; verify wallet payments; print kitchen tickets
- **Menu:** prices, sold out, hide/show, photos, extras and sauces
- **Posters:** the deals strip on the menu, with start and end dates
- **Reports, Customers, Settings:** sales, busiest hours, rider cash; regulars and blocking; hours, delivery areas, payments, promo codes

In the demo, orders live in the browser: open the site and the admin side by side and place an order.
The demo passcode is in the config (`shop.demoPin`). For a real restaurant, `npm run build:hostinger -- <slug>` makes a zip for Hostinger's normal web hosting: follow **docs/GO-LIVE.md**.
The design reasoning is in **docs/ORDERING-AND-ADMIN-PLAN.md**.

## Everyday commands

```bash
npm install
```

```bash
npm run dev
```

Runs the default client (Randy's) at http://localhost:5173. Add `?review` to the URL to outline every guessed field.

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
npm test
```

Runs the pricing tests, and checks the PHP server's rules against the website's (needs `php`). Browser checks: `node tests/browser/ordering.cjs`.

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

A tall section that plays a short film as visitors scroll: the item turns in, comes apart into labelled layers, slams back together, then a beauty shot with the price and **Add to order**. Moving the mouse (or dragging on a phone) turns it about ±30°. It's built from **one good photo**, so it looks exactly like the real thing; it isn't a full 360° model. three.js loads only when the section is near (about 130 KB gzipped), so the rest of the page stays light. Without WebGL it shows the cut-out photo.

1. **Take the photo.** The item on its own, straight from the side at eye level, in soft, even light, on a plain background. Every layer should be visible at the edge. Use the biggest file you have (2000 px or more).
2. **Build the 3D assets** (Python 3, once: `pip install "rembg[cpu]" onnxruntime opencv-python-headless pillow numpy`):
   `python3 scripts/photo-to-3d.py photo.jpg clients/<slug>/assets/3d/item`
   It cuts the item out, estimates its depth and writes `item-color.webp`, `item-depth.png`, `item.json` and `item-grid.jpg`. It runs on the CPU in under a minute; the models download on first run (about 1 GB in all). Everything it uses is free for commercial work: BiRefNet and rembg are MIT, Depth Anything V2 Small is Apache-2.0.
3. **Mark the layers.** Open `item-grid.jpg` and note, for each line between two layers (top first), a few points from left to right in its 0..1 grid. Put them in `cuts` in `item.json`, for example `[[[0, 0.42], [0.5, 0.33], [1, 0.31]], [[0, 0.64], [1, 0.54]]]`, or save them to a file and re-run with `--cuts cuts.json`. Four or five layers read best. `item-grid.jpg` is only for you; it's not committed.
4. **Add it to the config:** import `item.json`, `item-color.webp` and `item-depth.png` (see `clients/randys/config.ts`), then fill `showcase: { item, relief: { color, depth, meta }, layers, kicker, title, sub?, credit? }` with one `{ title, note }` per layer, top first, and add `'showcase'` to `sections`. The item's menu card gets a "3D" button that jumps to the section.

If the photo isn't the restaurant's own, check its licence allows commercial use, fill `credit`, and list it in `assets/3d/CREDITS.md`.

## Coded burger films (no camera, no AI video tool)

`scripts/burger-film/` builds burgers out of code and renders them with Blender's free ray tracer:

- `food.py`: the ingredients (bun, beef, zinger fillet, cheese, sauces, lettuce, onion ring, jalapeños, mushrooms, nachos)
- `recipes.py`: each menu item as a stack of ingredients, bottom to top. **Add a new burger here**
- `film.py`: the set, lights, camera and shots
- `render-all.sh`, then `encode.py`: render everything (2–3 hours on 4 cores, safe to stop and re-run) and write the site's files

```bash
python3 -m venv .venv && .venv/bin/pip install bpy scipy pillow
```

```bash
PY=.venv/bin/python OUT=/tmp/burger-film scripts/burger-film/render-all.sh
```

```bash
.venv/bin/python scripts/burger-film/encode.py /tmp/burger-film clients/randys/assets
```

In the config, `films` puts a clip on a menu card, `sequence.hero` is the hero loop, and `sequence.build: true` makes the scroll film build
the burger with labels timed by each callout's `at`. If the owner uploads their own photo in the admin, it replaces that burger's clip.
These are renders, not footage: keep the "3D render" labels until you have the restaurant's own photos and clips.

## Before you send a demo

- Open it with `?review` and confirm or remove everything outlined in red
- Set `demo.by` / `demo.contact` (your studio name and email) in the config
- Replace any stand-in video with the client's own burger (AI-VIDEO.md), and remove its `credit`
- Replace stand-in photos with the restaurant's own where you can
- Rebuild the 3D showcase from a photo of their own item (README → 3D showcase), and update its `credit`
- Check on a real phone: phones get lighter video frames
- Keep the "Concept demo" ribbon and footer note. It's honest, and it's your call-to-action

## Dev tools

- Add `?review` to any demo URL to outline every guessed field and stand-in photo.
