import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { UIMessageChunk } from "ai";
import type { StreamCursorChunk, TranscriptSeed } from "./types";
import { isDataUIPart, isToolUIPart } from "ai";
import { Array, HashMap, HashSet, Match, Option, pipe, Schema, Stream } from "effect";

interface CursorMessage {
  readonly id: Option.Option<string>;
  readonly steps: number;
  readonly parts: number;
  readonly stepParts: number;
  readonly stepTools: HashSet.HashSet<string>;
  readonly dataKeys: HashSet.HashSet<string>;
  readonly stepDataKeys: HashSet.HashSet<string>;
  readonly streamedStepDataKeys: HashSet.HashSet<string>;
  readonly partialTools: HashMap.HashMap<string, boolean>;
}

interface CursorAdvance {
  readonly next: CursorMessage;
  readonly before: Option.Option<StreamCursorChunk>;
  readonly forward: boolean;
  readonly after: Option.Option<StreamCursorChunk>;
}

type Stamped<Chunk> = readonly [CursorMessage, ReadonlyArray<Chunk | StreamCursorChunk>];

const DataChunk = Schema.Struct({
  type: Schema.TemplateLiteral("data-", Schema.String),
  id: Schema.optional(Schema.String),
  transient: Schema.optional(Schema.Boolean),
});

const isDataChunk = Schema.is(DataChunk);

const toolKey = (dynamic: boolean | undefined, toolCallId: string) =>
  `${dynamic === true ? "dynamic" : "static"}:${toolCallId}`;

const dataKey = (type: string, id: string) => `${type}:${id}`;

const partDataKey = (part: TranscriptPart) =>
  isDataUIPart(part)
    ? Option.map(Option.fromNullable(part.id), (id) => dataKey(part.type, id))
    : Option.none();

const partToolKey = (part: TranscriptPart) =>
  isToolUIPart(part)
    ? Option.some(toolKey(part.type === "dynamic-tool", part.toolCallId))
    : Option.none();

const messageOf = (id: Option.Option<string>, parts: readonly TranscriptPart[]) => {
  const stepStart = pipe(
    Array.findLastIndex(parts, ({ type }) => type === "step-start"),
    Option.map((index) => index + 1),
    Option.getOrElse(() => 0),
  );
  const currentStep = Array.drop(parts, stepStart);

  return {
    id,
    steps: Array.filter(parts, ({ type }) => type === "step-start").length,
    parts: parts.length,
    stepParts: currentStep.length,
    stepTools: HashSet.fromIterable(Array.filterMap(currentStep, partToolKey)),
    dataKeys: HashSet.fromIterable(Array.filterMap(parts, partDataKey)),
    stepDataKeys: HashSet.fromIterable(Array.filterMap(currentStep, partDataKey)),
    streamedStepDataKeys: HashSet.empty<string>(),
    partialTools: HashMap.empty<string, boolean>(),
  };
};

const pushPart = (message: CursorMessage) => ({
  ...message,
  parts: message.parts + 1,
  stepParts: message.stepParts + 1,
});

const touchTool = (message: CursorMessage, key: string) =>
  HashSet.has(message.stepTools, key)
    ? message
    : { ...pushPart(message), stepTools: HashSet.add(message.stepTools, key) };

const hasStepTool = (message: CursorMessage, toolCallId: string) =>
  HashSet.has(message.stepTools, toolKey(false, toolCallId)) ||
  HashSet.has(message.stepTools, toolKey(true, toolCallId));

const touchData = (message: CursorMessage, chunk: typeof DataChunk.Type) => {
  if (chunk.transient === true) return message;

  return Option.match(Option.fromNullable(chunk.id), {
    onNone: () => pushPart(message),
    onSome: (id) => {
      const key = dataKey(chunk.type, id);

      return HashSet.has(message.dataKeys, key)
        ? message
        : {
            ...pushPart(message),
            dataKeys: HashSet.add(message.dataKeys, key),
            stepDataKeys: HashSet.add(message.stepDataKeys, key),
            streamedStepDataKeys: HashSet.add(message.streamedStepDataKeys, key),
          };
    },
  });
};

const startStep = (message: CursorMessage) => ({
  ...message,
  steps: message.steps + 1,
  parts: message.parts + 1,
  stepParts: 0,
  stepTools: HashSet.empty<string>(),
  stepDataKeys: HashSet.empty<string>(),
  streamedStepDataKeys: HashSet.empty<string>(),
});

const resetStep = (message: CursorMessage) => ({
  ...message,
  parts: message.parts - message.stepParts,
  stepParts: 0,
  stepTools: HashSet.empty<string>(),
  dataKeys: HashSet.difference(message.dataKeys, message.stepDataKeys),
  stepDataKeys: HashSet.empty<string>(),
  streamedStepDataKeys: HashSet.empty<string>(),
  partialTools: HashMap.empty<string, boolean>(),
});

const enterMessage = (message: CursorMessage, messageId: string | undefined) =>
  Option.match(Option.fromNullable(messageId), {
    onNone: () => message,
    onSome: (id) =>
      !Option.contains(message.id, id) && message.parts > 0
        ? messageOf(Option.some(id), [])
        : { ...message, id: Option.some(id) },
  });

const applyChunk = (message: CursorMessage, chunk: UIMessageChunk) =>
  Match.value(chunk).pipe(
    Match.when(
      {
        type: Match.is(
          "text-start",
          "reasoning-start",
          "custom",
          "file",
          "reasoning-file",
          "source-url",
          "source-document",
        ),
      },
      () => pushPart(message),
    ),
    Match.when({ type: "tool-input-start" }, ({ toolCallId, dynamic }) =>
      touchTool(
        {
          ...message,
          partialTools: HashMap.set(message.partialTools, toolCallId, dynamic === true),
        },
        toolKey(dynamic, toolCallId),
      ),
    ),
    Match.when({ type: "tool-input-available" }, ({ toolCallId, dynamic }) =>
      touchTool(message, toolKey(dynamic, toolCallId)),
    ),
    Match.when({ type: "tool-input-delta" }, ({ toolCallId }) =>
      Option.match(HashMap.get(message.partialTools, toolCallId), {
        onNone: () => message,
        onSome: (dynamic) => touchTool(message, toolKey(dynamic, toolCallId)),
      }),
    ),
    Match.when({ type: "tool-input-error" }, ({ toolCallId, dynamic }) =>
      hasStepTool(message, toolCallId) ? message : touchTool(message, toolKey(dynamic, toolCallId)),
    ),
    Match.when({ type: "reset-step" }, () => resetStep(message)),
    Match.when(isDataChunk, (data) => touchData(message, data)),
    Match.orElse(() => message),
  );

const rewritesUnstreamedPart = (message: CursorMessage, chunk: UIMessageChunk) =>
  pipe(
    chunk,
    Option.liftPredicate(isDataChunk),
    Option.filter(({ transient }) => transient !== true),
    Option.flatMap(({ type, id }) =>
      Option.map(Option.fromNullable(id), (dataId) => dataKey(type, dataId)),
    ),
    Option.exists(
      (key) =>
        HashSet.has(message.dataKeys, key) && !HashSet.has(message.streamedStepDataKeys, key),
    ),
  );

const cursorOf = (message: CursorMessage) =>
  Option.map(
    message.id,
    (messageId): StreamCursorChunk => ({
      type: "data-streamCursor",
      transient: true,
      data: { messageId, step: message.steps, partIndex: message.parts },
    }),
  );

const advance = (message: CursorMessage, chunk: UIMessageChunk) =>
  Match.value(chunk).pipe(
    Match.when({ type: "start" }, ({ messageId }): CursorAdvance => {
      const next = enterMessage(message, messageId);

      return { next, before: Option.none(), forward: true, after: cursorOf(next) };
    }),
    Match.when(
      { type: "start-step" },
      (): CursorAdvance => ({
        next: startStep(message),
        before: cursorOf(message),
        forward: true,
        after: Option.none(),
      }),
    ),
    Match.orElse(
      (other): CursorAdvance => ({
        next: applyChunk(message, other),
        before: Option.none(),
        forward: !rewritesUnstreamedPart(message, other),
        after: Option.none(),
      }),
    ),
  );

export interface StampStreamCursorsOptions<Chunk extends UIMessageChunk, E, R> {
  readonly stream: Stream.Stream<Chunk, E, R>;
  readonly seed?: Pick<TranscriptSeed, "messageId" | "parts">;
}

export const stampStreamCursors = <Chunk extends UIMessageChunk, E, R>({
  stream,
  seed,
}: StampStreamCursorsOptions<Chunk, E, R>) =>
  stream.pipe(
    Stream.mapAccum(
      Option.match(Option.fromNullable(seed), {
        onNone: () => messageOf(Option.none(), []),
        onSome: ({ messageId, parts }) => messageOf(Option.some(messageId), parts),
      }),
      (message, chunk): Stamped<Chunk> => {
        const { next, before, forward, after } = advance(message, chunk);

        return [
          next,
          pipe(
            Option.toArray(before),
            Array.appendAll(forward ? [chunk] : []),
            Array.appendAll(Option.toArray(after)),
          ),
        ];
      },
    ),
    Stream.flattenIterables,
  );
