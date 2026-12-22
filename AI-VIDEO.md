# Making a client's scroll video

The hero and the "Every Don has a code" turntable are driven by a short video, cut into frames that play forward and backward as you scroll.
Don of Burgers currently uses **3D renders made in code** (README → Coded burger films), labelled as renders on the page. Real footage beats them: swap it in when the owner films a clip.
Replace it with the client's own burger before the demo goes in front of them.

You need **one 5–15 second vertical clip of their signature burger, turning slowly on a dark background.** There are two ways to get it.

---

## Option A: film it (most realistic, about 15 minutes)

1. Put the burger on a cake turntable or lazy susan. A plate on a cheap rotating stand works too.
2. Use a black or very dark background: black card, a dark wall or a dark cloth, about 1 m behind the burger.
3. Light it with one soft light from the front-left (a window works), plus a small warm light or lamp behind it for a rim glow. Turn off the overhead lights.
4. Set the phone on a tripod or a stack of books at burger height. Shoot **vertical, 4K, 25 or 30 fps**. Lock focus and exposure (long-press on iPhone).
5. Rotate the stand slowly and evenly, about one full turn in 15–20 seconds. Keep your hands out of frame (spin it from below).

Ask the restaurant to make one fresh for you. A glossy, just-assembled burger with the cheese still soft looks a lot better than one that has been sitting.

## Option B: generate it from a photo (image-to-video AI)

Works with Kling (2.x "Professional"), Runway (Gen-4), Google Veo, Luma Ray or Hailuo.

**1. Prepare the start image**

- Take the client's best burger photo (Instagram or their Foodpanda listing), **with their permission**.
- Remove the background (remove.bg, Photoshop or Canva) and put the burger on pure black.
- Extend the canvas to **9:16 vertical**, with the burger centred and taking up about 70% of the width. Leave space above and below it.
- If the photo is small, upscale it first (Topaz, Magnific or Krea). AI video copies blur faithfully.

**2. Prompt** (paste as is, then edit what's in brackets)

```
Premium food commercial product shot. The exact burger from the reference image
sits on a dark slate surface against a pure black background. The camera slowly
and smoothly orbits around the burger at eye level, about 180 degrees, in one
continuous move. Soft warm key light from the front-left, a thin golden rim light
from behind. Glossy toasted sesame brioche bun, [melted cheddar draping over a
seared beef patty], fresh lettuce. A faint wisp of steam. Shallow depth of field,
crisp detail, realistic, 4K.
```

**Negative prompt** (if the tool has one):

```
text, logo, watermark, hands, people, plate change, extra burgers, morphing,
melting shapes, warping, flicker, cuts, zoom, fast motion
```

**Settings:** 9:16, 10 seconds if the tool allows (otherwise 5), camera motion "orbit" or "rotate" if there's a preset, motion strength low or medium.

**3. Pick a take**

Generate 3–4 takes and keep the one where:

- the sesame seeds, cheese and patty stay the *same* across the whole clip (no morphing)
- the motion is steady and one-directional, with no back-and-forth
- the burger stays roughly centred

A 180° orbit is fine. You don't need a full 360°: the page plays the clip once from top to bottom of the scroll.

---

## Turn the clip into frames

```bash
npm run frames -- don-of-burgers ~/Downloads/godfather-orbit.mp4
```

Useful flags:

| Flag | What it does |
|---|---|
| `--start 1.5 --end 9` | Keep only the clean part of the clip (seconds) |
| `--frames 120` | Number of frames (120 is the sweet spot; 90 for lighter pages) |
| `--crop 1080:1920:0:200` | Crop before scaling (`w:h:x:y` in source pixels) |
| `--quality 70` | WebP quality |

This writes `clients/<slug>/assets/sequence/desktop/*.webp` (720 px wide) and `mobile/*.webp` (420 px). Expect about 4–5 MB desktop and 2–3 MB mobile.
Frames load progressively (every 8th first, then fill in), so the page is usable straight away.
The command needs `ffmpeg` installed (`brew install ffmpeg` on a Mac, or `winget install ffmpeg` on Windows).

## Then, in the client's `config.ts`

1. In `sequence`, delete `credit` and `verify` (they belong to the stand-in clip).
2. `heroShare` (default 0.16) is the share of the clip the hero plays before the turntable section takes over.
3. Re-aim the callouts. `anatomy.callouts[].y` is the height on the frame, from 0 (top) to 1 (bottom). Open the page, scroll to the turntable and nudge each `y` until the dot sits on its ingredient.

No clip yet? Delete the `sequence` block, or leave the frames folder empty. The hero and turntable then fall back to the signature burger's photo, so a demo still works before the video exists.
