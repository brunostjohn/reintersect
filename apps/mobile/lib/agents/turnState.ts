import type { AgentErrorData, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { TurnMessageRecord, TurnSegment } from "./types";
import { Array, Option, pipe, Schema } from "effect";

type AgentPart = AgentUIMessage["parts"][number];

export type PendingClientPart = Extract<
  AgentPart,
  { type: "tool-multiChoice" | "tool-createConnection" }
>;

const CLIENT_TOOL_TYPES = ["tool-multiChoice", "tool-createConnection"] as const;

const PendingClientTools = Schema.Struct({
  pendingClientTools: Schema.Array(
    Schema.Struct({
      toolCallId: Schema.String,
      type: Schema.Literal(...CLIENT_TOOL_TYPES),
      input: Schema.Unknown,
    }),
  ),
});

const TextPart = Schema.Struct({ type: Schema.Literal("text"), text: Schema.String });

const ProgressPart = Schema.Struct({
  type: Schema.Literal("tool-ReportProgress"),
  input: Schema.Struct({ update: Schema.String }),
});

const OutcomePart = Schema.Union(
  Schema.Struct({
    type: Schema.Literal("tool-TaskComplete"),
    input: Schema.Struct({ summary: Schema.String }),
  }),
  Schema.Struct({
    type: Schema.Literal("tool-TaskFailed"),
    input: Schema.Struct({ reason: Schema.String }),
  }),
);

const PendingItem = Schema.Struct({
  type: Schema.Literal(...CLIENT_TOOL_TYPES),
  toolCallId: Schema.String,
  state: Schema.Literal("input-available"),
});

const ErrorPart = Schema.Struct({
  type: Schema.Literal("data-agentError"),
  data: Schema.Struct({ phase: Schema.String }),
});

export const segmentText = (segment: Pick<TurnSegment, "part">) =>
  Option.match(Schema.decodeUnknownOption(TextPart)(segment.part), {
    onNone: () => "",
    onSome: ({ text }) => text,
  });

export const progressText = (segment: Pick<TurnSegment, "part">) =>
  Option.match(Schema.decodeUnknownOption(ProgressPart)(segment.part), {
    onNone: () => "",
    onSome: ({ input }) => input.update.trim(),
  });

export const segmentOutcome = (segment: Pick<TurnSegment, "part">) =>
  Option.map(Schema.decodeUnknownOption(OutcomePart)(segment.part), (part) =>
    part.type === "tool-TaskComplete"
      ? { failed: false, sentence: part.input.summary.trim() }
      : { failed: true, sentence: part.input.reason.trim() },
  );

export const segmentError = (segment: Pick<TurnSegment, "kind" | "part">) =>
  pipe(
    Schema.decodeUnknownOption(ErrorPart)(segment.part),
    Option.filter(() => segment.kind === "error"),
    Option.map(
      (): AgentErrorData => (segment.part as Extract<AgentPart, { type: "data-agentError" }>).data,
    ),
  );

export const turnCopyText = (segments: readonly TurnSegment[]) =>
  pipe(
    Array.filter(segments, ({ kind }) => kind === "text"),
    Array.map((segment) => segmentText(segment).trim()),
    Array.filter((text) => text.length > 0),
    Array.join("\n\n"),
  );

export const turnFailure = (segments: readonly TurnSegment[]) =>
  Array.findFirst(segments, (segment) =>
    Option.exists(segmentError(segment), ({ phase }) => phase === "failed"),
  ).pipe(Option.flatMap(segmentError));

export const turnHasContent = (segments: readonly TurnSegment[], attachmentCount = 0) =>
  attachmentCount > 0 ||
  Array.some(segments, (segment) =>
    segment.kind === "chain"
      ? segment.itemCount > 0 || segment.items.length > 0
      : segment.kind !== "text" || segmentText(segment).trim().length > 0,
  );

interface PendingClientPartOptions {
  message: Pick<TurnMessageRecord, "transcriptSummary"> | undefined;
  segments: readonly TurnSegment[];
}

export const pendingClientPartOf = ({ message, segments }: PendingClientPartOptions) =>
  pipe(
    Schema.decodeUnknownOption(PendingClientTools)(message?.transcriptSummary),
    Option.flatMap(({ pendingClientTools }) => Array.head(pendingClientTools)),
    Option.map(
      ({ type, toolCallId, input }) =>
        ({ type, toolCallId, state: "input-available", input }) as PendingClientPart,
    ),
    Option.orElse(() =>
      pipe(
        Array.flatMap(segments, ({ items }) => items),
        Array.findLast(({ part }) => Schema.is(PendingItem)(part)),
        Option.map(({ part }) => part as PendingClientPart),
      ),
    ),
    Option.getOrUndefined,
  );
