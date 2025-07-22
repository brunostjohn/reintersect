import colorthief from "colorthief";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { emojiData } from "@reintersect/ui/emoji";
import { join } from "path";
import { SingleBar, Presets } from "cli-progress";
import { writeFile } from "fs/promises";

GlobalFonts.registerFromPath(join(__dirname, "AppleColorEmoji.ttf"), "AppleColorEmoji");

export const generateEmojiColourMaps = async () => {
  console.log("Generating emoji colour maps...");
  const bar = new SingleBar(
    { format: "generating emoji map [{bar}] {percentage}% | ETA: {eta}s | {value}/{total}" },
    Presets.shades_grey
  );
  bar.start(Object.keys(emojiData.emojis).length, 0);

  const emojiMaps: Record<string, string[]> = {};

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

const processOneEmoji = async (emojiText: string, emojiMaps: Record<string, string[]> = {}) => {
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

  for (const [r, g, b] of paletteArray) {
    const hex = `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
    emojiMaps[emojiText] = [...(emojiMaps[emojiText] || []), hex];
  }
};
