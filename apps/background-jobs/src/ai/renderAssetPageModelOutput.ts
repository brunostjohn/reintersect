import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool } from "@effect/ai";
import type { RenderAssetPage } from "#ai/tools/renderAssetPage";
import { Effect, Option, Schema } from "effect";
import { ToolExecutionFailedError } from "#ai/tools/lib";
import { AssetNotFoundError, loadAccessibleAsset } from "#assets/accessibleAsset";
import { PageRender } from "#services/pageRender";
import { nativeFileContent } from "./nativeFileOutput";

const RenderAssetPageModelOutputFailure = Schema.Union(
  AssetNotFoundError,
  ToolExecutionFailedError,
);

const RENDER_FAILED_NOTE =
  "The page image could not be rendered. Read the page's text with ViewAsset instead.";

type RenderAssetPageOutput = Tool.SuccessEncoded<typeof RenderAssetPage>;

interface RenderAssetPageModelOutputOptions {
  readonly input: Tool.Parameters<typeof RenderAssetPage>;
  readonly inputModalities: ReadonlyArray<string>;
  readonly output: RenderAssetPageOutput;
}

const jsonOutput = (value: RenderAssetPageOutput) =>
  ({ type: "json" as const, value }) satisfies ToolResultOutput;

const failureOutput = (error: typeof RenderAssetPageModelOutputFailure.Type) =>
  Schema.encode(RenderAssetPageModelOutputFailure)(error).pipe(
    Effect.map(
      (value) =>
        ({
          type: "error-text" as const,
          value: JSON.stringify({ error: value }),
        }) satisfies ToolResultOutput,
    ),
    Effect.orDie,
  );

const pageImageOutput = Effect.fn("ai.renderAssetPageModelOutput.image")(function* ({
  input,
  output,
}: RenderAssetPageModelOutputOptions) {
  const pageRender = yield* PageRender;

  const asset = yield* loadAccessibleAsset(input.assetId);
  const rendered = yield* pageRender
    .ensurePageRender({ fileUploadId: asset.id, page: input.page - 1 })
    .pipe(
      Effect.tapError((error) =>
        Effect.logWarning("Could not render an attachment page for the model", {
          cause: error,
          fileUploadId: asset.id,
          page: input.page,
        }),
      ),
      Effect.option,
    );

  return Option.match(rendered, {
    onNone: () => jsonOutput({ ...output, delivery: "unsupported", note: RENDER_FAILED_NOTE }),
    onSome: ({ bytes, mediaType }) =>
      nativeFileContent({
        json: output,
        mediaType,
        filename: `${asset.fileName} page ${input.page}.jpg`,
        data: bytes,
      }),
  });
});

export const renderAssetPageModelOutput = Effect.fn("ai.renderAssetPageModelOutput")(function* (
  options: RenderAssetPageModelOutputOptions,
) {
  if (options.output.delivery !== "native" || !options.inputModalities.includes("image")) {
    return jsonOutput(options.output);
  }

  return yield* pageImageOutput(options).pipe(
    Effect.catchTags({
      AssetNotFoundError: failureOutput,
      ToolExecutionFailedError: failureOutput,
    }),
  );
});
