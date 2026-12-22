# Stand-in photos (no longer used on the site)

The burger cards now use 3D renders (`assets/film`, made by `scripts/burger-film`). These files are kept only as a fallback.

These are free stock photos standing in until the restaurant supplies (or you shoot) photos of their own burgers.
They are not Don of Burgers' food. Each card shows a small "Stand-in photo" label, and `?review` mode outlines them.

Licences: [Pexels License](https://www.pexels.com/license/) and [Unsplash License](https://unsplash.com/license). Both allow free commercial use without attribution.

| File | Source page |
|---|---|
| the-godfather.webp | https://www.pexels.com/photo/burger-with-stir-fried-rolls-17313799/ |
| smokey-brando.webp | https://www.pexels.com/photo/close-up-shot-of-a-burger-10922930/ |
| don-carlo.webp | https://www.pexels.com/photo/close-up-shot-of-a-cheeseburger-on-gray-background-17325900/ (Hombre de Goma) |
| don-of-zingoo.webp | https://www.pexels.com/photo/close-up-of-chicken-burgers-17121731/ |
| the-django.webp | https://www.pexels.com/photo/crispy-fried-chicken-burger-with-fries-40899786/ |
| premium-zingoo.webp | https://www.pexels.com/photo/delicious-crispy-chicken-burger-and-fries-on-wooden-board-34407059/ (Mariam x) |
| don-montana.webp | https://unsplash.com/photos/pu6b4yIlQF4 |
| juicy-joe.webp | https://www.pexels.com/photo/gourmet-burger-on-grill-with-flame-33920157/ |
| chota-don.webp | https://www.pexels.com/photo/close-up-of-a-burger-13573666/ |

The original low-resolution crops of their 2019 poster are still in `../photos/` (real Don of Burgers food).
To switch an item back, change `stock('id')` to `photo('id')` in `config.ts` and remove its `photoCredit`.
