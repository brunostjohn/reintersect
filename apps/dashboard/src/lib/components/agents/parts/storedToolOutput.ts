import type { StepCodeBlock } from "$lib/components/agents/harness/harnessStepActivity";
import type { StoredConnectorCallView, StoredToolOutputView } from "./types";
import { webSearchSourcesOf } from "@reintersect/background-jobs/ai";
import { TOOL_OUTPUT_INLINE_MAX_BYTES } from "@reintersect/database/agentTranscript";
import { Array, Option, Schema } from "effect";

const storedMarker = { outputStored: Schema.Literal(true), bytes: Schema.Number };

const StoredConnectorCall = Schema.Struct({
  index: Schema.Number,
  tool_slug: Schema.optional(Schema.String),
  successful: Schema.Boolean,
  error: Schema.optional(Schema.String),
  itemCount: Schema.optional(Schema.Number),
  preview: Schema.optional(Schema.String),
  response: Schema.optional(Schema.Unknown),
});

const StoredConnectorOutput = Schema.Struct({
  ...storedMarker,
  error: Schema.optional(Schema.String),
  data: Schema.Struct({ results: Schema.Array(StoredConnectorCall) }),
});

const StoredPreviewOutput = Schema.Struct({ ...storedMarker, preview: Schema.String });

const connectorCall = (call: typeof StoredConnectorCall.Type): StoredConnectorCallView => ({
  index: call.index,
  toolSlug: call.tool_slug,
  successful: call.successful,
  error: call.error,
  itemCount: call.itemCount,
  preview: call.preview,
  sources: Array.dedupeWith(
    webSearchSourcesOf(call.response),
    (left, right) => left.hostname === right.hostname,
  ),
});

export const storedToolOutputOf = (output: unknown) =>
  Option.orElse(
    Option.map(
      Schema.decodeUnknownOption(StoredConnectorOutput)(output),
      ({ error, data }): StoredToolOutputView => ({
        kind: "connector",
        error,
        calls: Array.map(data.results, connectorCall),
      }),
    ),
    () =>
      Option.map(
        Schema.decodeUnknownOption(StoredPreviewOutput)(output),
        ({ preview }): StoredToolOutputView => ({ kind: "preview", preview }),
      ),
  );

export const largeOutputAsPlaintext = (block: StepCodeBlock) =>
  block.content.length > TOOL_OUTPUT_INLINE_MAX_BYTES ? { ...block, language: "plaintext" } : block;
