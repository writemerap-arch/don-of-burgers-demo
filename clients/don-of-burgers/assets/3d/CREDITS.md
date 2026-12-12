# 3D model

`godfather.glb` is a photogrammetry scan of a real double-decker cheeseburger, standing in for The Godfather until the restaurant's own burger is scanned.

- Original: ["Burgereeeee"](https://sketchfab.com/3d-models/3b3c48751a3d423f80585d38c55b3f97) by [Pelicula 360](https://sketchfab.com/foto.pelicula360)
- Licence: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Commercial use is allowed with credit, which the page shows under the viewer.
- Obtained via the Objaverse dataset (allenai/objaverse on Hugging Face)
- Changes: scaled to real-world size (13 cm across) with the base on the floor (so AR shows it life-size), textures converted to WebP, and the mesh welded and quantized with `npm run glb` (5.7 MB → 0.8 MB)

To scan their own burger: Polycam or Scaniverse on a phone (iPhone Pro with LiDAR is best). Walk slowly around the burger on a plain table, export GLB, then `npm run glb -- scan.glb godfather.glb 0.13` (see the README).
