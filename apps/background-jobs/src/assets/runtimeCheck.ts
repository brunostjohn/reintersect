/// <reference path="../wasm.d.ts" />
import type sharp from "sharp";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Duration, Effect, GlobalValue, Schema } from "effect";

export class AssetRuntimeUnavailableError extends Schema.TaggedError<AssetRuntimeUnavailableError>()(
  "AssetRuntimeUnavailableError",
  { module: Schema.Literal("sharp", "unpdf", "pdfium") },
) {}

const STAGED_SHARP_ENTRY = "node_modules/sharp/dist/index.cjs";

const requireSharp = (): typeof sharp => createRequire(import.meta.url)("sharp");

const requireStagedSharp = (): typeof sharp => {
  const binaryDirectory = dirname(process.execPath);

  return createRequire(join(binaryDirectory, "package.json"))(
    join(binaryDirectory, STAGED_SHARP_ENTRY),
  );
};

export const loadSharp = Effect.try(requireSharp).pipe(
  Effect.orElse(() => Effect.try(requireStagedSharp)),
  Effect.mapError(() => new AssetRuntimeUnavailableError({ module: "sharp" })),
);

export const loadUnpdf = Effect.tryPromise({
  try: () => import("unpdf"),
  catch: () => new AssetRuntimeUnavailableError({ module: "unpdf" }),
});

const PDFIUM_WASM_SPECIFIER = "@hyzyla/pdfium/pdfium.wasm";

const initPdfium = Effect.tryPromise({
  try: async () => {
    const { PDFiumLibrary } = await import("@hyzyla/pdfium");
    const wasmPath = await import("@hyzyla/pdfium/pdfium.wasm", { with: { type: "file" } }).then(
      ({ default: embeddedPath }) => embeddedPath,
      () => createRequire(import.meta.url).resolve(PDFIUM_WASM_SPECIFIER),
    );
    const wasm = await readFile(wasmPath);

    return PDFiumLibrary.init({ wasmBinary: new Uint8Array(wasm).buffer });
  },
  catch: () => new AssetRuntimeUnavailableError({ module: "pdfium" }),
});

export const [loadPdfium, invalidatePdfium] = GlobalValue.globalValue(
  "@reintersect/background-jobs/assets/pdfium",
  () => Effect.runSync(Effect.cachedInvalidateWithTTL(initPdfium, Duration.infinity)),
);

export const assetRuntimeStatus = Effect.all({
  sharp: Effect.isSuccess(loadSharp),
  unpdf: Effect.isSuccess(loadUnpdf),
  pdfium: Effect.isSuccess(loadPdfium),
});
