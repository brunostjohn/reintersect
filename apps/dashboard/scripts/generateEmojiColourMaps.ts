// @ts-expect-error - yeah it has no types, fck off
import colorthief from "colorthief";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { emojiData } from "@reintersect/ui/emoji";
import { join } from "path";
import { SingleBar, Presets } from "cli-progress";
import { writeFile } from "fs/promises";

GlobalFonts.registerFromPath(join(__dirname, "AppleColorEmoji.ttf"), "AppleColorEmoji");

export interface ColourMap {
  backgroundStyle: string;
  textStyle: string;
  borderStyleReacted: string;
  borderStyleUnreacted: string;
}

const colorLuminance = (hex: string, lum: number) => {
  hex = String(hex).replace(/[^0-9a-f]/gi, "");
  if (hex.length < 6) {
    hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
  }
  lum = lum || 0;

  let rgb = "#";

  let c: number | string;
  let i: number;
  for (i = 0; i < 3; i++) {
    c = parseInt(hex.substr(i * 2, 2), 16);
    c = Math.round(Math.min(Math.max(0, c + c * lum), 255)).toString(16);
    rgb += ("00" + c).substr(c.length);
  }

  return rgb;
};

export const generateEmojiColourMaps = async () => {
  console.log("Generating emoji colour maps...");
  const bar = new SingleBar(
    { format: "generating emoji map [{bar}] {percentage}% | ETA: {eta}s | {value}/{total}" },
    Presets.shades_grey
  );
  bar.start(Object.keys(emojiData.emojis).length, 0);

  const emojiMaps: Record<string, ColourMap> = {};

  for (const {
    skins: [{ native: emojiText }],
  } of Object.values(emojiData.emojis)) {
    await processOneEmoji(emojiText, emojiMaps);
    bar.increment();
  }

  bar.stop();
  console.log("Generated emoji colour maps!");
  await writeFile(join(__dirname, "emojiMaps.json"), JSON.stringify(emojiMaps, null, 2));
};

const processOneEmoji = async (emojiText: string, emojiMaps: Record<string, ColourMap> = {}) => {
  const canvas = createCanvas(200, 200);
  const ctx = canvas.getContext("2d");
  ctx.font = "175px AppleColorEmoji";

  const measured = ctx.measureText(emojiText);
  ctx.strokeText(emojiText, 0, measured.actualBoundingBoxAscent, 200);
  const image = canvas.toBuffer("image/png");
  if (!image || image.length === 0) {
    console.error("Failed to get image for", emojiText);
    return;
  }
  if (!colorthief) {
    console.error("colorthief is undefined");
    return;
  }
  if (!colorthief.getPalette) {
    console.error("Failed to get palette for", emojiText);
    return;
  }

  const palette = colorthief.getPalette(image) as Promise<[number, number, number][]>;
  if (!palette) {
    console.error("Failed to get palette for", emojiText);
    return;
  }

  const paletteArray = await palette;

  if (!paletteArray || paletteArray.length === 0) {
    console.error("Palette array is empty for", emojiText);
    return;
  }

  const hex = (r: number, g: number, b: number) =>
    `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
  emojiMaps[emojiText] = {
    backgroundStyle: `background: linear-gradient(to right bottom, ${paletteArray
      ?.slice(0, 3)
      .map(([r, g, b]) => hex(r, g, b))
      .map((c) => colorLuminance(c, -0.2))
      .sort()
      .join(", ")})`,
    textStyle: `color: ${colorLuminance(paletteArray.map(([r, g, b]) => hex(r, g, b)).toSorted()?.[Math.round((paletteArray.length / 4) * 3)] ?? "#000000", 0.9)}`,
    borderStyleReacted: `background: linear-gradient(to left bottom, ${paletteArray
      .slice(0, 3)
      .map(([r, g, b]) => hex(r, g, b))
      .map((c) => colorLuminance(c, -0.2))
      .join(", ")})`,
    borderStyleUnreacted: `background: linear-gradient(to left bottom, ${paletteArray
      .slice(0, 3)
      .map(([r, g, b]) => hex(r, g, b))
      .map((c) => `${c}a0`)
      .join(", ")})`,
  };
};
