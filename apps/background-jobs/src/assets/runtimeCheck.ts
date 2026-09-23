import type sharp from "sharp";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Effect, Schema } from "effect";

export class AssetRuntimeUnavailableError extends Schema.TaggedError<AssetRuntimeUnavailableError>()(
  "AssetRuntimeUnavailableError",
  { module: Schema.Literal("sharp", "unpdf") },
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

export const assetRuntimeStatus = Effect.all({
  sharp: Effect.isSuccess(loadSharp),
  unpdf: Effect.isSuccess(loadUnpdf),
});
