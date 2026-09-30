import type { Font } from "satori";
import type { OgAssetLoader } from "./types";
import { Resvg } from "@resvg/resvg-js";
import opentype from "@shuding/opentype.js";
import { Effect } from "effect";
import satori from "satori";
import { htmlToSatori } from "./htmlToSatori";

const MEASURED_GLYPH_RENDER_OPTIONS = {
  ...opentype.Font.prototype.defaultRenderOptions,
  kerning: false,
};

opentype.Font.prototype.defaultRenderOptions = MEASURED_GLYPH_RENDER_OPTIONS;

export interface RenderOgImageOptions {
  readonly html: string;
  readonly width: number;
  readonly height: number;
  readonly fonts: readonly Font[];
  readonly loadAdditionalAsset?: OgAssetLoader;
}

export const renderOgImage = Effect.fn("shared.og.render")(function* ({
  html,
  width,
  height,
  fonts,
  loadAdditionalAsset,
}: RenderOgImageOptions) {
  const svg = yield* Effect.promise(() =>
    satori(htmlToSatori(html), { width, height, fonts: [...fonts], loadAdditionalAsset }),
  );

  return yield* Effect.sync(
    () =>
      new Uint8Array(
        new Resvg(svg, {
          fitTo: { mode: "width", value: width },
          font: { loadSystemFonts: false },
        })
          .render()
          .asPng(),
      ),
  );
});
