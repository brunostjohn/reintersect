import type { JSONValue } from "@ai-sdk/provider";
import type { ToolResultOutput } from "@ai-sdk/provider-utils";
import { assetKind } from "#assets/assetDocument";

export const MAX_NATIVE_TOOL_FILE_BYTES = 20 * 1024 * 1024;

export const nativeModality = (mediaType: string | undefined) => {
  if (mediaType === undefined) return undefined;

  const kind = assetKind(mediaType);

  return kind === "image" || kind === "pdf" ? kind : undefined;
};

export interface NativeFileContentOptions {
  readonly json: JSONValue;
  readonly mediaType: string;
  readonly filename: string | undefined;
  readonly data: Uint8Array;
}

export const nativeFileContent = ({ json, mediaType, filename, data }: NativeFileContentOptions) =>
  ({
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
  }) satisfies ToolResultOutput;
