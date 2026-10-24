import type { JSONObject } from "@ai-sdk/provider";
import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import { Array, Effect } from "effect";
import { loadModelImages } from "#assets/modelImages";
import { nativeFilesContent } from "./nativeFileOutput";

export const TOOL_PAGE_IMAGE_LIMIT = 4;

interface NativeImagesModelOutputOptions {
  readonly output: Readonly<JSONObject>;
  readonly assetIds: ReadonlyArray<string>;
  readonly inputModalities: ReadonlyArray<string>;
}

export const nativeImagesModelOutput = Effect.fn("ai.nativeImagesModelOutput")(function* ({
  output,
  assetIds,
  inputModalities,
}: NativeImagesModelOutputOptions) {
  const json = { type: "json" as const, value: output } satisfies ToolResultOutput;

  if (!inputModalities.includes("image") || Array.isEmptyReadonlyArray(assetIds)) return json;

  const images = yield* loadModelImages({ assetIds, limit: TOOL_PAGE_IMAGE_LIMIT });

  if (Array.isEmptyReadonlyArray(images)) return json;

  return nativeFilesContent({
    json: { ...output, attachedImages: Array.map(images, ({ assetId }) => assetId) },
    files: Array.map(images, ({ bytes, fileName, mediaType }) => ({
      mediaType,
      filename: fileName,
      data: bytes,
    })),
  });
});
