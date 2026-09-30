/// <reference path="../wasm.d.ts" />
import type * as RtcNode from "@livekit/rtc-node";
import type sharp from "sharp";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Duration, Effect, GlobalValue, Schema } from "effect";

export class AssetRuntimeUnavailableError extends Schema.TaggedError<AssetRuntimeUnavailableError>()(
  "AssetRuntimeUnavailableError",
  { module: Schema.Literal("sharp", "unpdf", "pdfium") },
) {}

export class RtcNodeUnavailableError extends Schema.TaggedError<RtcNodeUnavailableError>()(
  "RtcNodeUnavailableError",
  { message: Schema.String },
) {}

const STAGED_SHARP_ENTRY = "node_modules/sharp/dist/index.cjs";
const STAGED_RTC_NODE_ENTRY = "node_modules/livekit-rtc-bundle/index.cjs";
const STAGED_RTC_NODE_BINDING = "node_modules/livekit-rtc-bundle/rtc-node.node";
const NATIVE_LIBRARY_PATH_VARIABLE = "NAPI_RS_NATIVE_LIBRARY_PATH";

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

const requireRtcNode = (): typeof RtcNode => createRequire(import.meta.url)("@livekit/rtc-node");

const requireStagedRtcNode = (): typeof RtcNode => {
  const binaryDirectory = dirname(process.execPath);

  process.env[NATIVE_LIBRARY_PATH_VARIABLE] ??= join(binaryDirectory, STAGED_RTC_NODE_BINDING);

  return createRequire(join(binaryDirectory, "package.json"))(
    join(binaryDirectory, STAGED_RTC_NODE_ENTRY),
  );
};

export const loadRtcNode = Effect.try(requireRtcNode).pipe(
  Effect.orElse(() => Effect.try(requireStagedRtcNode)),
  Effect.mapError(
    () => new RtcNodeUnavailableError({ message: "The LiveKit realtime runtime is unavailable" }),
  ),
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
  rtcNode: Effect.isSuccess(loadRtcNode),
  pdfium: Effect.isSuccess(loadPdfium),
});
