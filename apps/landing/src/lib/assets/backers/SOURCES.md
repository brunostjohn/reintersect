# Backer portraits: sources

Portraits for the /about "Backed by" section and the faces on the hero's backers line.

- `jeff-dean.jpg`: Jeff Dean's LinkedIn profile photo (400 by 400), supplied by Fabia Becaus on 2026-10-23 in place of the Wikimedia Commons portrait. Confirm Jeff is happy with it before the page ships.
- `leah-culver.jpg`: Leah Culver's headshot (400 by 400), supplied by Bruno St John on 2026-10-24 in place of the Wikimedia Commons placeholder. Confirm Leah is happy with it before the page ships.
- `jeff-dean-dither.png` and `leah-culver-dither.png`: the dithered stand-ins rendered from the photos above. Re-render them whenever a photo changes: capture the /about portrait's dither canvas at 313 by 313 cells with reduced motion on, so it shows the resting frame, and snap every pixel to the four portrait inks.
- `jeff-dean-avatar-{56,84}.png` and `leah-culver-avatar-{56,84}.png`: the hero's backer faces at 2x and 3x of 28px, cropped from the dithered stand-ins and dithered again at that size in the same four inks. Re-render them whenever a stand-in changes.
