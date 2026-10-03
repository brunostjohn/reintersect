import type { ShowPreviewRequest } from "./types.ts";
import { harnessToolName } from "@reintersect/database/agentTranscript";
import { PreviewPath } from "@reintersect/effect/previewUrls";
import { Array, Option, Schema } from "effect";

const SHOW_PREVIEW_TOOL = /^(?:mcp__harness-tools__)?ShowPreview$/u;

const RequestedCall = Schema.Struct({
  type: Schema.String,
  toolName: Schema.optional(Schema.String),
  toolCallId: Schema.String,
  state: Schema.Literal("input-available", "output-available"),
  input: Schema.Struct({ previewId: Schema.String, path: Schema.optional(Schema.Unknown) }),
});

const decodePath = Schema.decodeUnknownOption(PreviewPath);

const toRequest = (part: unknown) =>
  Schema.decodeUnknownOption(RequestedCall)(part).pipe(
    Option.filter((call) =>
      Option.exists(harnessToolName(call), (name) => SHOW_PREVIEW_TOOL.test(name)),
    ),
    Option.map(
      ({ toolCallId, input }): ShowPreviewRequest => ({
        toolCallId,
        previewId: input.previewId,
        path: Option.getOrUndefined(decodePath(input.path)),
      }),
    ),
  );

export const showPreviewRequests = (parts: ReadonlyArray<unknown>) =>
  Array.filterMap(parts, toRequest);
