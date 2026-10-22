import geistMedium from "@fontsource/geist/files/geist-latin-500-normal.woff?inline";
import geistSemibold from "@fontsource/geist/files/geist-latin-600-normal.woff?inline";
import { Array, Either, Encoding } from "effect";
import { ogTextMeasure } from "./ogTextMeasure";

const fontData = (dataUri: string) =>
  Uint8Array.from(Either.getOrThrow(Encoding.decodeBase64(dataUri.slice(dataUri.indexOf(",") + 1))))
    .buffer;

export const GEIST_TEXT_MEASURE = ogTextMeasure(
  Array.map(
    [
      { dataUri: geistMedium, weight: 500 },
      { dataUri: geistSemibold, weight: 600 },
    ] as const,
    ({ dataUri, weight }) => ({ name: "Geist", data: fontData(dataUri), weight, style: "normal" }),
  ),
);
