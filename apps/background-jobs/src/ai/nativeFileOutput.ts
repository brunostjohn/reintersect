import type { JSONValue } from "@ai-sdk/provider";
import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import { Match, String } from "effect";

export const MAX_NATIVE_TOOL_FILE_BYTES = 20 * 1024 * 1024;

export const nativeModality = (mediaType: string | undefined) =>
  Match.value(mediaType ?? "").pipe(
    Match.when(String.startsWith("image/"), () => "image" as const),
    Match.when("application/pdf", () => "pdf" as const),
    Match.orElse(() => undefined),
  );

export interface NativeFilePart {
  readonly mediaType: string;
  readonly filename: string | undefined;
  readonly data: Uint8Array;
}

export interface NativeFilesContentOptions {
  readonly json: unknown;
  readonly files: ReadonlyArray<NativeFilePart>;
}

export const nativeFilesContent = ({ json, files }: NativeFilesContentOptions) =>
  ({
    type: "content" as const,
    value: [
      { type: "text" as const, text: JSON.stringify(json) },
      ...files.map(({ mediaType, filename, data }) => ({
        type: "file" as const,
        mediaType,
        filename,
        data: { type: "data" as const, data },
      })),
    ],
  }) satisfies ToolResultOutput;

export interface NativeFileContentOptions extends NativeFilePart {
  readonly json: JSONValue;
}

export const nativeFileContent = ({ json, ...file }: NativeFileContentOptions) =>
  nativeFilesContent({ json, files: [file] });
