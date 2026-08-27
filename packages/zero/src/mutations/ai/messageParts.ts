import type { ReadonlyJSONValue } from "@reintersect/database/zero";
import { type AgentClientToolName, agentClientToolCancellations } from "@reintersect/effect/schema";
import { Array, Match, Option, Schema } from "effect";

const StoredJsonValue = Schema.declare((value): value is ReadonlyJSONValue => value !== undefined, {
  identifier: "StoredJsonValue",
});

const ClientToolPartSchema = Schema.Struct(
  {
    type: Schema.String,
    toolCallId: Schema.optional(Schema.String),
    state: Schema.optional(Schema.String),
    input: Schema.optional(StoredJsonValue),
  },
  { key: Schema.String, value: StoredJsonValue },
);

export const AssistantMessageEnvelopeSchema = Schema.Struct(
  { parts: Schema.Array(StoredJsonValue) },
  { key: Schema.String, value: StoredJsonValue },
);

const CreateConnectionCancellationInput = Schema.Struct({ toolkitSlug: Schema.String });
const MultiChoiceCancellationInput = Schema.Struct({
  questions: Schema.Array(Schema.Struct({ title: Schema.String })),
});

const cancellationOutput = (toolName: AgentClientToolName, input: ReadonlyJSONValue | undefined) =>
  Match.value(toolName).pipe(
    Match.when("createConnection", () =>
      Schema.decodeUnknownOption(CreateConnectionCancellationInput)(input).pipe(
        Option.map(agentClientToolCancellations.createConnection),
        Option.map((output): ReadonlyJSONValue => output),
      ),
    ),
    Match.when("multiChoice", () =>
      Schema.decodeUnknownOption(MultiChoiceCancellationInput)(input).pipe(
        Option.map(agentClientToolCancellations.multiChoice),
        Option.map((output): ReadonlyJSONValue => output),
      ),
    ),
    Match.exhaustive,
  );

const CLIENT_TOOL_PART_NAMES: Record<string, AgentClientToolName> = {
  "tool-createConnection": "createConnection",
  "tool-multiChoice": "multiChoice",
};

export const cancelledClientToolPart = (
  part: ReadonlyJSONValue,
): Option.Option<ReadonlyJSONValue> =>
  Schema.decodeUnknownOption(ClientToolPartSchema)(part).pipe(
    Option.filter((candidate) => candidate.state === "input-available"),
    Option.flatMap((candidate) =>
      Option.fromNullable(CLIENT_TOOL_PART_NAMES[candidate.type]).pipe(
        Option.flatMap((toolName) => cancellationOutput(toolName, candidate.input)),
        Option.map(
          (output): ReadonlyJSONValue => ({ ...candidate, state: "output-available", output }),
        ),
      ),
    ),
  );

interface RejectTarget {
  readonly toolCallId: string;
  readonly toolName: AgentClientToolName;
}

export const rejectedClientToolMessage = (
  message: ReadonlyJSONValue,
  { toolCallId, toolName }: RejectTarget,
): Option.Option<ReadonlyJSONValue> =>
  Option.gen(function* () {
    const envelope = yield* Schema.decodeUnknownOption(AssistantMessageEnvelopeSchema)(message);

    const partType = `tool-${toolName}`;
    const pendingIndex = yield* Array.findFirstIndex(envelope.parts, (part) =>
      Schema.decodeUnknownOption(ClientToolPartSchema)(part).pipe(
        Option.exists(
          (candidate) => candidate.type === partType && candidate.toolCallId === toolCallId,
        ),
      ),
    );
    const pending = yield* Array.get(envelope.parts, pendingIndex);
    const settled = yield* cancelledClientToolPart(pending);

    return { ...envelope, parts: Array.replace(envelope.parts, pendingIndex, settled) };
  });

export const MAX_COPY_EVENTS = 1000;

const STREAMING_PART_STATES = ["streaming", "input-streaming"];

const CopiedPartProbe = Schema.Struct({
  type: Schema.String,
  state: Schema.optional(Schema.String),
});

const settledPart = (part: ReadonlyJSONValue): Option.Option<ReadonlyJSONValue> => {
  const probe = Schema.decodeUnknownOption(CopiedPartProbe)(part);

  if (Option.isNone(probe)) return Option.some(part);
  if (probe.value.state !== undefined && STREAMING_PART_STATES.includes(probe.value.state)) {
    return Option.none();
  }

  return cancelledClientToolPart(part).pipe(Option.orElseSome(() => part));
};

const isSubstantivePart = (part: ReadonlyJSONValue) =>
  Schema.decodeUnknownOption(CopiedPartProbe)(part).pipe(
    Option.match({ onNone: () => true, onSome: ({ type }) => type !== "step-start" }),
  );

export const settledCopiedAssistantMessage = (
  message: ReadonlyJSONValue,
  newMessageId: string,
): Option.Option<ReadonlyJSONValue> =>
  Schema.decodeUnknownOption(AssistantMessageEnvelopeSchema)(message).pipe(
    Option.map((envelope) => ({
      envelope,
      settled: Array.filterMap(envelope.parts, settledPart),
    })),
    Option.filter(({ settled }) => settled.some(isSubstantivePart)),
    Option.map(
      ({ envelope, settled }): ReadonlyJSONValue => ({
        ...envelope,
        id: newMessageId,
        parts: settled,
      }),
    ),
  );
