import { mapFont, mapMono } from "./theme";

const FONT_WAIT_MS = 1500;

const PROBE_PX = 12;

const PROBE_WEIGHTS = [300, 400, 500, 600, 700, 800, 900];

export const waitForPassportFonts = (fonts: FontFaceSet) =>
  Promise.race([
    Promise.all([
      ...PROBE_WEIGHTS.map((weight) => fonts.load(mapFont(weight, PROBE_PX))),
      fonts.load(mapMono(400, PROBE_PX)),
    ]),
    new Promise<void>((resolve) => {
      setTimeout(resolve, FONT_WAIT_MS);
    }),
  ]);
