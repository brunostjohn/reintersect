import type { StoryReadContentOptions, StoryReadFactsBundle } from "#stories/write/loopTypes";
import type { ApplyReadOptions } from "#stories/write/readRecords";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { NO_READ_CONTENT } from "#stories/write/discordContent";
import { joinSentences } from "#stories/write/evidence/excerpt";
import { callSegmentKey } from "#stories/write/readCallFacts";
import {
  CardLineSchema,
  cardExcerpt,
  containerCovered,
  decodeRead,
  keyRecord,
  markdownDraft,
  UNREADABLE_READ,
  withExcerpt,
} from "#stories/write/readRecords";

const ConversationMessage = Schema.Struct({
  id: Schema.String,
  role: Schema.Literal("person", "agent"),
  content: Schema.String,
});

type ConversationMessage = typeof ConversationMessage.Type;

const ConversationDecision = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  summary: Schema.String,
});

const ConversationRead = Schema.Struct({
  id: Schema.String,
  kind: Schema.Literal("post", "agent"),
  title: Schema.String,
  content: Schema.String,
  messages: Schema.Array(Schema.Unknown),
  decision: Schema.NullOr(ConversationDecision),
  card: Schema.NullOr(CardLineSchema),
});

const conversationMessages = (messages: ReadonlyArray<unknown>) =>
  Array.filterMap(messages, (message) => decodeRead(ConversationMessage)(message));

export const conversationReadRefs = (output: unknown) =>
  Option.map(decodeRead(ConversationRead)(output), (read) => {
    const messages = conversationMessages(read.messages);

    return {
      id: read.id,
      kind: read.kind,
      messageIds: Array.map(
        Array.filter(messages, ({ role }) => role === "person"),
        ({ id }) => id,
      ),
      answerIds: Array.map(
        Array.filter(messages, ({ role }) => role === "agent"),
        ({ id }) => id,
      ),
      decisionIds: Array.map(Option.toArray(Option.fromNullable(read.decision)), ({ id }) => id),
    };
  });

export const conversationReadContent = ({ output }: StoryReadContentOptions) =>
  Option.match(
    Option.filter(conversationReadRefs(output), ({ kind }) => kind === "post"),
    {
      onNone: () => NO_READ_CONTENT,
      onSome: ({ id }) => ({ ...NO_READ_CONTENT, postIds: [id] }),
    },
  );

const messageDraft = (
  facts: StoryReadFactsBundle,
  kind: "post" | "agent",
  { id, role, content }: ConversationMessage,
) =>
  kind === "agent" && role === "agent"
    ? markdownDraft(HashMap.get(facts.answers, id), content)
    : markdownDraft(HashMap.get(facts.messages, id), content);

export const applyConversationRead = Effect.fn("stories.write.read.conversation")(function* ({
  output,
  facts,
  scope,
}: ApplyReadOptions) {
  const decoded = decodeRead(ConversationRead)(output);

  if (Option.isNone(decoded) || !containerCovered(facts, scope)) return UNREADABLE_READ;

  const read = decoded.value;
  const opening =
    read.kind === "post"
      ? markdownDraft(HashMap.get(facts.messages, read.id), read.content)
      : Option.none();
  const root = yield* keyRecord(scope, read, opening);
  const messages = yield* Effect.forEach(conversationMessages(read.messages), (message) =>
    keyRecord(scope, message, messageDraft(facts, read.kind, message)),
  );
  const decision = yield* Effect.transposeMapOption(Option.fromNullable(read.decision), (made) =>
    keyRecord(
      scope,
      made,
      markdownDraft(
        HashMap.get(facts.decisions, made.id),
        joinSentences([`Decision: ${made.title}`, made.summary]),
      ),
    ),
  );
  const card = yield* Effect.transposeMapOption(Option.fromNullable(read.card), (line) =>
    keyRecord(
      scope,
      line,
      Option.flatMap(HashMap.get(facts.cards, read.id), withExcerpt(cardExcerpt(read.title, line))),
    ),
  );

  return {
    ...root,
    messages,
    decision: Option.getOrNull(decision),
    card: Option.getOrNull(card),
  };
});

const ChatMessageEntry = Schema.Struct({
  kind: Schema.Literal("message"),
  id: Schema.String,
  text: Schema.String,
});

const CircleChatRead = Schema.Struct({
  circle: Schema.Struct({ id: Schema.String }),
  entries: Schema.Array(Schema.Unknown),
});

export const circleChatRefs = (output: unknown) =>
  Option.map(decodeRead(CircleChatRead)(output), ({ circle, entries }) => ({
    circleId: circle.id,
    messageIds: Array.filterMap(entries, (entry) =>
      Option.map(decodeRead(ChatMessageEntry)(entry), ({ id }) => id),
    ),
  }));

export const circleChatContent = ({ output }: StoryReadContentOptions) =>
  Option.match(circleChatRefs(output), {
    onNone: () => NO_READ_CONTENT,
    onSome: ({ messageIds }) => ({ ...NO_READ_CONTENT, messageIds }),
  });

export const applyCircleChat = Effect.fn("stories.write.read.circleChat")(function* ({
  output,
  facts,
  scope,
}: ApplyReadOptions) {
  const decoded = decodeRead(CircleChatRead)(output);

  if (Option.isNone(decoded) || !containerCovered(facts, scope)) return UNREADABLE_READ;

  const entries = yield* Effect.forEach(decoded.value.entries, (entry) =>
    Option.match(decodeRead(ChatMessageEntry)(entry), {
      onNone: () => Effect.succeed(entry),
      onSome: (message) =>
        keyRecord(
          scope,
          message,
          markdownDraft(HashMap.get(facts.messages, message.id), message.text),
        ),
    }),
  );

  return { ...decoded.value, entries };
});

const SEGMENT_CITE = /\[s(\d+)\]/g;

const CallText = Schema.Struct({ text: Schema.String });

export const CallInput = Schema.Struct({ callId: Schema.String });

export const callSegmentSeqs = (output: unknown) =>
  Option.match(decodeRead(CallText)(output), {
    onNone: () => Array.empty<number>(),
    onSome: ({ text }) =>
      Array.dedupe(
        Array.map(Array.fromIterable(text.matchAll(SEGMENT_CITE)), ([, seq]) => Number(seq)),
      ),
  });

export const applyCallText = Effect.fn("stories.write.read.callText")(function* ({
  input,
  output,
  facts,
  scope,
}: ApplyReadOptions) {
  const decoded = decodeRead(CallText)(output);

  if (Option.isNone(decoded) || !containerCovered(facts, scope)) return UNREADABLE_READ;

  const callId = Option.match(decodeRead(CallInput)(input), {
    onNone: () => "",
    onSome: (call) => call.callId,
  });
  const keyed = yield* Effect.forEach(callSegmentSeqs(output), (seq) =>
    Option.match(
      Option.filter(HashMap.get(facts.segments, callSegmentKey(callId, seq)), ({ gate }) =>
        scope.covered(gate),
      ),
      {
        onNone: () => Effect.succeed(Option.none<readonly [number, string]>()),
        onSome: (draft) =>
          Effect.map(scope.registry.register(draft), (key) => Option.some([seq, key] as const)),
      },
    ),
  );
  const keys = HashMap.fromIterable(Array.getSomes(keyed));
  const text = decoded.value.text.replace(SEGMENT_CITE, (cite, seq: string) =>
    Option.match(HashMap.get(keys, Number(seq)), {
      onNone: () => cite,
      onSome: (key) => `[s${seq} ${key}]`,
    }),
  );

  return { ...decoded.value, text };
});

export const noReadContent = () => NO_READ_CONTENT;

export const applyContainerOnly = ({ output, facts, scope }: ApplyReadOptions) =>
  Effect.succeed(containerCovered(facts, scope) ? output : UNREADABLE_READ);
