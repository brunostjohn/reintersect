import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import type { Tool } from "@effect/ai";
import type { ReadFile } from "#ai/tools/coding/tools";
import { Effect, Schema } from "effect";
import { CodingActionableError, CodingToolFailure } from "#ai/tools/coding/errors";
import { normalizeCodingToolFailure } from "#ai/tools/coding/handlers";
import { CodingWorkspace } from "#services/codingWorkspace";
import { regularFileSize } from "#services/codingWorkspacePaths";

const MAX_NATIVE_TOOL_FILE_BYTES = 20 * 1024 * 1024;

interface ReadFileModelOutputOptions {
  readonly input: Tool.Parameters<typeof ReadFile>;
  readonly output: Tool.SuccessEncoded<typeof ReadFile>;
  readonly inputModalities: ReadonlyArray<string>;
}

export const readFileModelOutput = Effect.fn("ai.readFileModelOutput")(function* ({
  input,
  output,
  inputModalities,
}: ReadFileModelOutputOptions) {
  const workspace = yield* CodingWorkspace;

  return yield* Effect.gen(function* () {
    const { mediaType } = output;
    if (
      mediaType === undefined ||
      (!mediaType.startsWith("image/") && mediaType !== "application/pdf") ||
      !inputModalities.includes(mediaType === "application/pdf" ? "pdf" : "image")
    ) {
      return { type: "json" as const, value: output } satisfies ToolResultOutput;
    }
    if ((output.bytes ?? 0) > MAX_NATIVE_TOOL_FILE_BYTES) {
      return yield* new CodingActionableError({
        code: "OUTPUT_LIMIT_EXCEEDED",
        message: "This file is too large for native model input.",
        suggestedRecovery: "Resize the image or extract the relevant PDF pages with a command.",
      });
    }

    const located = yield* workspace.filePath(input);
    const currentBytes = yield* regularFileSize(located);
    if (currentBytes > MAX_NATIVE_TOOL_FILE_BYTES) {
      return yield* new CodingActionableError({
        code: "OUTPUT_LIMIT_EXCEEDED",
        message: "This file is too large for native model input.",
        suggestedRecovery: "Create a smaller file and read that instead.",
      });
    }
    const bytes = yield* located.sandbox.readBinaryFile({ path: located.absolute });
    if (bytes.byteLength > MAX_NATIVE_TOOL_FILE_BYTES) {
      return yield* new CodingActionableError({
        code: "OUTPUT_LIMIT_EXCEEDED",
        message: "This file grew beyond the native model input limit.",
        suggestedRecovery: "Create a smaller file and read that instead.",
      });
    }

    return {
      type: "content" as const,
      value: [
        { type: "text" as const, text: JSON.stringify(output) },
        {
          type: "file" as const,
          mediaType,
          filename: input.path.split("/").at(-1),
          data: { type: "data" as const, data: bytes },
        },
      ],
    } satisfies ToolResultOutput;
  }).pipe(
    normalizeCodingToolFailure,
    Effect.catchAll((error) =>
      Schema.encode(CodingToolFailure)(error).pipe(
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
