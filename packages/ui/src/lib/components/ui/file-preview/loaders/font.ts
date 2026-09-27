import type { Font, FontCollection } from "fontkit";
import { Array, Effect, Match, Option, pipe, Record } from "effect";
import {
  FilePreviewDecodeError,
  FilePreviewLibraryLoadError,
} from "#lib/components/ui/file-preview/errors.js";

export interface FontVariationAxis {
  tag: string;
  name: string;
  min: number;
  default: number;
  max: number;
}

export interface FontPreview {
  familyName: string;
  subfamilyName: string;
  family: string;
  variationAxes: ReadonlyArray<FontVariationAxis>;
}

export interface LoadFontOptions {
  bytes: Uint8Array;
  id: string;
}

const importFontkit = Effect.tryPromise({
  try: () => import("fontkit"),
  catch: () => new FilePreviewLibraryLoadError({ library: "fontkit" }),
});

const primaryFont = (parsed: Font | FontCollection) =>
  Match.value(parsed).pipe(
    Match.discriminator("type")("TTC", "DFont", (collection) => Array.head(collection.fonts)),
    Match.orElse((font) => Option.some(font)),
  );

const readMetadata = (font: Font) => ({
  familyName: font.familyName,
  subfamilyName: font.subfamilyName,
  variationAxes: pipe(
    Record.toEntries(font.variationAxes),
    Array.filterMap(([tag, axis]) =>
      Option.map(Option.fromNullable(axis), (value) => ({ tag, ...value })),
    ),
  ),
});

const registerFace = (family: string, bytes: Uint8Array) =>
  Effect.acquireRelease(
    Effect.tryPromise({
      try: () => new FontFace(family, bytes.slice().buffer).load(),
      catch: () => new FilePreviewDecodeError(),
    }).pipe(Effect.tap((face) => Effect.sync(() => document.fonts.add(face)))),
    (face) => Effect.sync(() => document.fonts.delete(face)),
  );

export const loadFont = Effect.fn("filePreview.loadFont")(function* ({
  bytes,
  id,
}: LoadFontOptions) {
  const fontkit = yield* importFontkit;

  const font = yield* Effect.try({
    try: () => fontkit.create(bytes as Buffer),
    catch: () => new FilePreviewDecodeError(),
  }).pipe(
    Effect.flatMap(primaryFont),
    Effect.catchTag("NoSuchElementException", () => new FilePreviewDecodeError()),
  );

  const metadata = yield* Effect.try({
    try: () => readMetadata(font),
    catch: () => new FilePreviewDecodeError(),
  });

  const family = `rei-preview-${id}`;
  yield* registerFace(family, bytes);

  return { ...metadata, family } satisfies FontPreview;
});
