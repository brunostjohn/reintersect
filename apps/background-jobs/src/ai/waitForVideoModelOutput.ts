import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool } from "@effect/ai";
import type { WaitForVideo } from "#ai/tools/waitForVideo";
import { Effect } from "effect";
import { viewAssetModelOutput } from "./viewAssetModelOutput";

interface WaitForVideoModelOutputOptions {
  readonly codingEnabled: boolean;
  readonly inputModalities: ReadonlyArray<string>;
  readonly input: Tool.Parameters<typeof WaitForVideo>;
  readonly output: Tool.SuccessEncoded<typeof WaitForVideo>;
}

export const waitForVideoModelOutput = Effect.fn("ai.waitForVideoModelOutput")(function* ({
  codingEnabled,
  inputModalities,
  input,
  output,
}: WaitForVideoModelOutputOptions) {
  if (!("delivery" in output)) {
    return { type: "json" as const, value: output } satisfies ToolResultOutput;
  }

  return yield* viewAssetModelOutput({
    codingEnabled,
    inputModalities,
    input: { assetId: input.assetId },
    output,
  });
});
