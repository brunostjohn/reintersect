import type {
  StoredToolOutputMarker,
  StoredToolOutputPreview,
  StoredTranscriptItemDetail,
  TranscriptItemDetailRow,
  TranscriptPart,
} from "#agentTranscript/types";
import { Option, Predicate, pipe, Schema } from "effect";
import { connectorOutputSummary, outputPreview } from "#agentTranscript/connectorOutput";
import { harnessToolName } from "#agentTranscript/harnessTools";

export const TOOL_OUTPUT_INLINE_MAX_BYTES = 256 * 1024;

const CONNECTOR_EXECUTE_TOOL_NAMES: ReadonlySet<string> = new Set([
  "ExecuteConnectorTools",
  "mcp__harness-tools__ExecuteConnectorTools",
]);

const encoder = new TextEncoder();

const StoredToolOutputMarkerSchema = Schema.Struct({
  outputStored: Schema.Literal(true),
  bytes: Schema.Number,
});

type SettledToolPart = Extract<TranscriptPart, { state: "output-available" }>;

export const isStoredToolOutput = Schema.is(StoredToolOutputMarkerSchema);

const isSettledToolPart = (part: TranscriptPart): part is SettledToolPart =>
  "state" in part && part.state === "output-available" && "output" in part;

const withOutput = (part: SettledToolPart, output: unknown): TranscriptPart => ({
  ...part,
  output,
});

const isConnectorExecutePart = (part: SettledToolPart) =>
  Option.exists(harnessToolName(part), (name) => CONNECTOR_EXECUTE_TOOL_NAMES.has(name));

const storedOutputOf = (part: SettledToolPart) => {
  const json = JSON.stringify(part.output);
  const marker: StoredToolOutputMarker = {
    outputStored: true,
    bytes: encoder.encode(json).byteLength,
  };

  return pipe(
    Option.liftPredicate(part, isConnectorExecutePart),
    Option.map(({ output }) => connectorOutputSummary({ output, marker })),
    Option.orElse(() =>
      Option.liftPredicate(
        { preview: outputPreview(part.output), ...marker } satisfies StoredToolOutputPreview,
        ({ bytes }) => bytes > TOOL_OUTPUT_INLINE_MAX_BYTES,
      ),
    ),
  );
};

export const storedItemDetail = (detail: TranscriptItemDetailRow): StoredTranscriptItemDetail =>
  pipe(
    Option.liftPredicate(detail.part, isSettledToolPart),
    Option.filter(({ output }) => Predicate.isNotNullable(output) && !isStoredToolOutput(output)),
    Option.flatMap((part) => Option.map(storedOutputOf(part), (stored) => ({ part, stored }))),
    Option.match({
      onNone: () => ({ detail, output: Option.none() }),
      onSome: ({ part, stored }) => ({
        detail: { ...detail, part: withOutput(part, stored) },
        output: Option.some({
          itemId: detail.itemId,
          conversationId: detail.conversationId,
          output: part.output,
        }),
      }),
    }),
  );

export const restoredDetailPart = (part: TranscriptPart, stored: Option.Option<unknown>) =>
  pipe(
    Option.liftPredicate(part, isSettledToolPart),
    Option.filter(({ output }) => isStoredToolOutput(output)),
    Option.flatMap((settled) => Option.map(stored, (output) => withOutput(settled, output))),
    Option.getOrElse(() => part),
  );
