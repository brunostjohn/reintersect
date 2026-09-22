import type { JSONValue } from "@ai-sdk/provider";
import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import { Effect, Schema } from "effect";
import { normalizeCodingToolFailure } from "#ai/tools/coding/codingToolFailure";
import { CodingActionableError, CodingToolFailure } from "#ai/tools/coding/errors";
import { CodingWorkspace } from "#services/codingWorkspace";
import { regularFileSize } from "#services/codingWorkspacePaths";

const MAX_NATIVE_TOOL_FILE_BYTES = 20 * 1024 * 1024;

const tooLarge = (message: string, suggestedRecovery: string) =>
  new CodingActionableError({ code: "OUTPUT_LIMIT_EXCEEDED", message, suggestedRecovery });

export interface SandboxFileModelOutputOptions {
  readonly path: string;
  readonly mediaType: string | undefined;
  readonly filename: string | undefined;
  readonly json: JSONValue;
  readonly inputModalities: ReadonlyArray<string>;
  readonly bytes?: number;
}

const nativeModality = (mediaType: string | undefined) => {
  if (mediaType === undefined) return undefined;
  if (mediaType === "application/pdf") return "pdf";
  if (mediaType.startsWith("image/")) return "image";

  return undefined;
};

export const sandboxFileModelOutput = Effect.fn("ai.sandboxFileModelOutput")(function* ({
  path,
  mediaType,
  filename,
  json,
  inputModalities,
  bytes,
}: SandboxFileModelOutputOptions) {
  const workspace = yield* CodingWorkspace;

  const modality = nativeModality(mediaType);

  if (mediaType === undefined || modality === undefined || !inputModalities.includes(modality)) {
    return { type: "json" as const, value: json } satisfies ToolResultOutput;
  }

  return yield* Effect.gen(function* () {
    if ((bytes ?? 0) > MAX_NATIVE_TOOL_FILE_BYTES) {
      return yield* tooLarge(
        "This file is too large for native model input.",
        "Resize the image or extract the relevant PDF pages with a command.",
      );
    }

    const located = yield* workspace.filePath({ path });
    const currentBytes = yield* regularFileSize(located);
    if (currentBytes > MAX_NATIVE_TOOL_FILE_BYTES) {
      return yield* tooLarge(
        "This file is too large for native model input.",
        "Create a smaller file and read that instead.",
      );
    }
    const data = yield* located.sandbox.readBinaryFile({ path: located.absolute });
    if (data.byteLength > MAX_NATIVE_TOOL_FILE_BYTES) {
      return yield* tooLarge(
        "This file grew beyond the native model input limit.",
        "Create a smaller file and read that instead.",
      );
    }

    return {
      type: "content" as const,
      value: [
        { type: "text" as const, text: JSON.stringify(json) },
        {
          type: "file" as const,
          mediaType,
          filename,
          data: { type: "data" as const, data },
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
