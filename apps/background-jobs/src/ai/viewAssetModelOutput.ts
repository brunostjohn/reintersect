import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool } from "@effect/ai";
import { Effect, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { nativeTooLargeNote, type ViewAsset } from "#ai/tools/viewAsset";
import { AssetNotFoundError, loadAccessibleAsset } from "#assets/accessibleAsset";
import { readModelInputImage } from "#assets/modelInputImage";
import { readUploadBytes } from "#assets/readUploadBytes";
import { MAX_NATIVE_TOOL_FILE_BYTES, nativeFileContent } from "./nativeFileOutput";

const ViewAssetModelOutputFailure = Schema.Union(AssetNotFoundError, ToolExecutionFailedError);

interface ViewAssetModelOutputOptions {
  readonly codingEnabled: boolean;
  readonly input: Tool.Parameters<typeof ViewAsset>;
  readonly output: Tool.SuccessEncoded<typeof ViewAsset>;
}

export const viewAssetModelOutput = Effect.fn("ai.viewAssetModelOutput")(function* ({
  codingEnabled,
  input,
  output,
}: ViewAssetModelOutputOptions) {
  const json = { type: "json" as const, value: output } satisfies ToolResultOutput;

  if (output.delivery !== "native") return json;

  return yield* Effect.gen(function* () {
    const asset = yield* loadAccessibleAsset(input.assetId);

    const { bytes, mediaType } = yield* withSafeToolFailure(
      Effect.if(asset.mimeType.startsWith("image/"), {
        onTrue: () => readModelInputImage({ orgId: asset.member.organizationId, file: asset }),
        onFalse: () =>
          readUploadBytes(asset).pipe(
            Effect.map((data) => ({ bytes: data, mediaType: asset.mimeType })),
          ),
      }),
    );
    if (bytes.byteLength > MAX_NATIVE_TOOL_FILE_BYTES) {
      return {
        type: "json" as const,
        value: {
          ...output,
          delivery: "unsupported" as const,
          note: nativeTooLargeNote(codingEnabled),
        },
      } satisfies ToolResultOutput;
    }

    return nativeFileContent({
      json: output,
      mediaType,
      filename: asset.fileName,
      data: bytes,
    });
  }).pipe(
    Effect.catchAll((error) =>
      Schema.encode(ViewAssetModelOutputFailure)(error).pipe(
        Effect.map(
          (value) =>
            ({
              type: "error-text" as const,
              value: JSON.stringify({ error: value }),
            }) satisfies ToolResultOutput,
        ),
        Effect.orDie,
      ),
    ),
  );
});
