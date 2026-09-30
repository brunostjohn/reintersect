import type { Font } from "satori";
import type { AppleEmojiFont, OgAssetLoader } from "./types";
import { Effect, Encoding, Option } from "effect";
import { loadOgEmojiFont } from "$lib/server/ogEmoji";

const EMOJI_LANGUAGE_CODE = "emoji";

const NO_FONTS: Font[] = [];

const PNG_DATA_URI_PREFIX = "data:image/png;base64,";

const TRANSPARENT_PIXEL_PNG = `${PNG_DATA_URI_PREFIX}iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR42mNgAAIAAAUAAen63NgAAAAASUVORK5CYII=`;

const appleEmojiAssetLoader =
  (font: AppleEmojiFont): OgAssetLoader =>
  (languageCode, segment) =>
    Promise.resolve(
      languageCode === EMOJI_LANGUAGE_CODE
        ? Option.match(font.image(segment), {
            onNone: () => TRANSPARENT_PIXEL_PNG,
            onSome: (png) => `${PNG_DATA_URI_PREFIX}${Encoding.encodeBase64(png)}`,
          })
        : NO_FONTS,
    );

export const makeOgAssetLoader = Effect.map(loadOgEmojiFont, appleEmojiAssetLoader);
