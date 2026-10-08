import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import {
  EMOJI_COLOUR_SAMPLE_SIZE,
  type EmojiColourMap,
  emojiColourMapFromPalette,
  type PaletteColour,
} from "@reintersect/effect/emojiColours";
import { emojiData } from "@reintersect/ui/emoji";
import { Presets, SingleBar } from "cli-progress";
// @ts-expect-error - yeah it has no types, fck off
import colorthief from "colorthief";
import { Array, Effect, Option } from "effect";

GlobalFonts.registerFromPath(join(__dirname, "AppleColorEmoji.ttf"), "AppleColorEmoji");

const EMOJI_FONT = "175px AppleColorEmoji";

const EMOJI_COLOUR_MAPS_PATH = join(
  __dirname,
  "..",
  "..",
  "..",
  "packages",
  "effect",
  "src",
  "emojiColours",
  "emojiMaps.json",
);

const processOneEmoji = async (emojiText: string): Promise<Option.Option<EmojiColourMap>> => {
  const canvas = createCanvas(EMOJI_COLOUR_SAMPLE_SIZE, EMOJI_COLOUR_SAMPLE_SIZE);
  const ctx = canvas.getContext("2d");
  ctx.font = EMOJI_FONT;

  const measured = ctx.measureText(emojiText);
  ctx.strokeText(emojiText, 0, measured.actualBoundingBoxAscent, EMOJI_COLOUR_SAMPLE_SIZE);
  const image = canvas.toBuffer("image/png");
  if (!image || image.length === 0) {
    console.error("Failed to get image for", emojiText);
    return Option.none();
  }
  if (!colorthief) {
    console.error("colorthief is undefined");
    return Option.none();
  }
  if (!colorthief.getPalette) {
    console.error("Failed to get palette for", emojiText);
    return Option.none();
  }

  const palette = colorthief.getPalette(image) as Promise<PaletteColour[]>;
  if (!palette) {
    console.error("Failed to get palette for", emojiText);
    return Option.none();
  }

  const paletteArray = await palette;

  if (!paletteArray || paletteArray.length === 0) {
    console.error("Palette array is empty for", emojiText);
    return Option.none();
  }

  return Option.some(emojiColourMapFromPalette(paletteArray));
};

export const generateEmojiColourMaps = async () => {
  console.log("Generating emoji colour maps...");
  const emojiTexts = Array.map(
    Object.values(emojiData.emojis),
    ({ skins: [{ native: emojiText }] }) => emojiText,
  );
  const bar = new SingleBar(
    { format: "generating emoji map [{bar}] {percentage}% | ETA: {eta}s | {value}/{total}" },
    Presets.shades_grey,
  );
  bar.start(emojiTexts.length, 0);

  const entries = await Effect.runPromise(
    Effect.forEach(emojiTexts, (emojiText) =>
      Effect.promise(() => processOneEmoji(emojiText)).pipe(
        Effect.map(Option.map((emojiMap) => [emojiText, emojiMap] as const)),
        Effect.tap(() => Effect.sync(() => bar.increment())),
      ),
    ),
  );

  bar.stop();
  console.log("Generated emoji colour maps!");

  const emojiMaps = Object.fromEntries(Array.getSomes(entries));

  await writeFile(EMOJI_COLOUR_MAPS_PATH, JSON.stringify(emojiMaps));
};
