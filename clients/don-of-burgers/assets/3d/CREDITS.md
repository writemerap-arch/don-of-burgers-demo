# 3D showcase

The Godfather in 3D is built from one stand-in photo of a similar burger (double beef, double cheese, onion rings), until the restaurant's own burger is photographed.

- Photo: ["Burger with stir fried rolls"](https://www.pexels.com/photo/burger-with-stir-fried-rolls-17313799/) on Pexels
- Licence: [Pexels licence](https://www.pexels.com/license/). Free for commercial use, no credit required; the page credits it anyway.
- Made with `scripts/photo-to-3d.py`: cut out with BiRefNet (MIT, via rembg), depth from Depth Anything V2 Small (Apache-2.0), layer cuts traced by hand.
  - `godfather-color.webp`: the cut-out photo
  - `godfather-depth.png`: its depth, 16-bit in red + green
  - `godfather.json`: size, depth scale and the four layer cuts

To rebuild it from their own burger, see README → 3D showcase.
