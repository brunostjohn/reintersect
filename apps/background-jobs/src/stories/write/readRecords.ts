import type {
  StoryReadContentOptions,
  StoryReadDraft,
  StoryReadFacts,
  StoryReadFactsBundle,
  StoryReadScope,
} from "#stories/write/loopTypes";
import { Array, Effect, HashMap, Match, Option, Schema, String } from "effect";
import { NO_READ_CONTENT } from "#stories/write/discordContent";
import { joinSentences, markdownExcerpt } from "#stories/write/evidence/excerpt";
import { callSegmentKey } from "#stories/write/readCallFacts";

const PRESERVE = { onExcessProperty: "preserve" } as const;

export const decodeRead = <A, I>(schema: Schema.Schema<A, I>) =>
  Schema.decodeUnknownOption(schema, PRESERVE);

export const UNREADABLE_READ = {
  note: "This isn't something everyone this story is written for can see, so the read returned nothing. Write from what you already have.",
};

export const EMPTY_READ_FACTS: StoryReadFactsBundle = {
  container: Option.none(),
  circles: HashMap.empty(),
  messages: HashMap.empty(),
  decisions: HashMap.empty(),
  cards: HashMap.empty(),
  answers: HashMap.empty(),
  segments: HashMap.empty(),
  memories: HashMap.empty(),
  stories: HashMap.empty(),
};

export const withExcerpt = (excerpt: string) => (facts: StoryReadFacts) =>
  Option.map(
    Option.liftPredicate(excerpt, String.isNonEmpty),
    (text): StoryReadDraft => ({ ...facts, excerpt: text }),
  );

export const markdownDraft = (facts: Option.Option<StoryReadFacts>, markdown: string) =>
  Option.flatMap(facts, withExcerpt(markdownExcerpt(markdown)));

export const CardLineSchema = Schema.Struct({
  phase: Schema.String,
  whereStands: Schema.NullOr(Schema.String),
  waitingWhy: Schema.NullOr(Schema.String),
});

export const cardExcerpt = (title: string, card: typeof CardLineSchema.Type) =>
  markdownExcerpt(
    joinSentences([
      title,
      `Phase: ${card.phase}`,
      ...Option.toArray(
        Option.map(Option.fromNullable(card.whereStands), (line) => `Where it stands: ${line}`),
      ),
      ...Option.toArray(Option.fromNullable(card.waitingWhy)),
    ]),
  );

export const containerCovered = ({ container }: StoryReadFactsBundle, scope: StoryReadScope) =>
  Option.exists(container, scope.covered);

export const circleCovered = (
  { circles }: StoryReadFactsBundle,
  scope: StoryReadScope,
  circleId: string,
) => Option.exists(HashMap.get(circles, circleId), scope.covered);

export const keyRecord = <A extends object>(
  scope: StoryReadScope,
  record: A,
  draft: Option.Option<StoryReadDraft>,
) =>
  Option.match(
    Option.filter(draft, ({ gate }) => scope.covered(gate)),
    {
      onNone: () => Effect.succeed(record),
      onSome: (covered) =>
        Effect.map(scope.registry.register(covered), (evidence) => ({ ...record, evidence })),
    },
  );

export interface ApplyReadOptions {
  readonly input: unknown;
  readonly output: unknown;
  readonly facts: StoryReadFactsBundle;
  readonly scope: StoryReadScope;
}

const CircleRef = Schema.Struct({ id: Schema.String });

const MessageHit = Schema.Struct({
  kind: Schema.Literal("conversation", "reply"),
  id: Schema.String,
  circle: CircleRef,
  excerpt: Schema.String,
  conversationId: Schema.optional(Schema.String),
});

const ChatMessageHit = Schema.Struct({
  kind: Schema.Literal("chatMessage"),
  messageId: Schema.String,
  circle: CircleRef,
  excerpt: Schema.String,
  conversationId: Schema.optional(Schema.String),
});

const DecisionHit = Schema.Struct({
  kind: Schema.Literal("decision"),
  id: Schema.String,
  circle: CircleRef,
  title: Schema.String,
  excerpt: Schema.String,
  conversationId: Schema.optional(Schema.String),
});

const CallHit = Schema.Struct({
  kind: Schema.Literal("call"),
  id: Schema.String,
  circle: CircleRef,
  segmentSeq: Schema.optional(Schema.Number),
  conversationId: Schema.optional(Schema.String),
});

const CircleHit = Schema.Struct({ kind: Schema.Literal("circle"), id: Schema.String });

const PersonHit = Schema.Struct({ kind: Schema.Literal("person") });

const SearchHit = Schema.Union(
  MessageHit,
  ChatMessageHit,
  DecisionHit,
  CallHit,
  CircleHit,
  PersonHit,
);

type SearchHit = typeof SearchHit.Type;

const SearchOutput = Schema.Struct({ results: Schema.Array(Schema.Unknown) });

export const STORY_SEARCH_KINDS = [
  "conversation",
  "reply",
  "decision",
  "call",
  "circle",
  "person",
] as const;

const searchHits = (output: unknown) =>
  Option.match(decodeRead(SearchOutput)(output), {
    onNone: () => Array.empty<SearchHit>(),
    onSome: ({ results }) => Array.filterMap(results, (result) => decodeRead(SearchHit)(result)),
  });

const hitCircle = (hit: SearchHit) =>
  "circle" in hit ? Option.some(hit.circle.id) : Option.none();

export const searchRefs = (output: unknown) => {
  const hits = searchHits(output);

  return {
    circleIds: Array.getSomes(
      Array.map(hits, (hit) => (hit.kind === "circle" ? Option.some(hit.id) : hitCircle(hit))),
    ),
    messageIds: Array.filterMap(hits, (hit) =>
      Match.value(hit).pipe(
        Match.when({ kind: "chatMessage" }, ({ messageId }) => Option.some(messageId)),
        Match.when({ kind: "conversation" }, ({ id }) => Option.some(id)),
        Match.when({ kind: "reply" }, ({ id }) => Option.some(id)),
        Match.orElse(() => Option.none<string>()),
      ),
    ),
    decisionIds: Array.filterMap(hits, (hit) =>
      hit.kind === "decision" ? Option.some(hit.id) : Option.none(),
    ),
    calls: Array.filterMap(hits, (hit) =>
      hit.kind === "call"
        ? Option.map(Option.fromNullable(hit.segmentSeq), (seq) => ({ callId: hit.id, seq }))
        : Option.none(),
    ),
  };
};

const hitConversation = (hit: SearchHit) =>
  Match.value(hit).pipe(
    Match.when({ kind: "conversation" }, ({ id }) => Option.some(id)),
    Match.orElse((other) =>
      "conversationId" in other ? Option.fromNullable(other.conversationId) : Option.none(),
    ),
  );

const hitMessage = (hit: SearchHit) =>
  Match.value(hit).pipe(
    Match.when({ kind: "chatMessage" }, ({ messageId }) => Option.some(messageId)),
    Match.when({ kind: "reply" }, ({ id }) => Option.some(id)),
    Match.orElse(() => Option.none<string>()),
  );

export const searchContent = ({ output }: StoryReadContentOptions) => {
  const hits = searchHits(output);

  return {
    ...NO_READ_CONTENT,
    postIds: Array.dedupe(Array.filterMap(hits, hitConversation)),
    messageIds: Array.dedupe(Array.filterMap(hits, hitMessage)),
  };
};

const hitDraft = (facts: StoryReadFactsBundle, hit: SearchHit) =>
  Match.value(hit).pipe(
    Match.when({ kind: "chatMessage" }, ({ messageId, excerpt }) =>
      markdownDraft(HashMap.get(facts.messages, messageId), excerpt),
    ),
    Match.when({ kind: "decision" }, ({ id, title, excerpt }) =>
      markdownDraft(
        HashMap.get(facts.decisions, id),
        joinSentences([`Decision: ${title}`, excerpt]),
      ),
    ),
    Match.when({ kind: "call" }, ({ id, segmentSeq }) =>
      Option.flatMap(Option.fromNullable(segmentSeq), (seq) =>
        HashMap.get(facts.segments, callSegmentKey(id, seq)),
      ),
    ),
    Match.when({ kind: "conversation" }, ({ id, excerpt }) =>
      markdownDraft(HashMap.get(facts.messages, id), excerpt),
    ),
    Match.when({ kind: "reply" }, ({ id, excerpt }) =>
      markdownDraft(HashMap.get(facts.messages, id), excerpt),
    ),
    Match.orElse(() => Option.none<StoryReadDraft>()),
  );

const hitVisible = (facts: StoryReadFactsBundle, scope: StoryReadScope, hit: SearchHit) =>
  Match.value(hit).pipe(
    Match.when({ kind: "person" }, () => true),
    Match.when({ kind: "circle" }, ({ id }) => circleCovered(facts, scope, id)),
    Match.orElse((bound) =>
      Option.exists(hitCircle(bound), (circleId) => circleCovered(facts, scope, circleId)),
    ),
  );

export const applySearch = Effect.fn("stories.write.read.search")(function* ({
  output,
  facts,
  scope,
}: ApplyReadOptions) {
  const decoded = decodeRead(SearchOutput)(output);

  if (Option.isNone(decoded)) return UNREADABLE_READ;

  const visible = Array.filter(searchHits(output), (hit) => hitVisible(facts, scope, hit));
  const results = yield* Effect.forEach(visible, (hit) =>
    keyRecord(scope, hit, hitDraft(facts, hit)),
  );

  return { ...decoded.value, results };
});

const ListedConversation = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  summary: Schema.NullOr(Schema.String),
  circle: CircleRef,
  card: Schema.NullOr(CardLineSchema),
});

type ListedConversation = typeof ListedConversation.Type;

const ConversationListOutput = Schema.Struct({ conversations: Schema.Array(Schema.Unknown) });

const listedConversations = (output: unknown) =>
  Option.match(decodeRead(ConversationListOutput)(output), {
    onNone: () => Array.empty<ListedConversation>(),
    onSome: ({ conversations }) =>
      Array.filterMap(conversations, (listed) => decodeRead(ListedConversation)(listed)),
  });

export const conversationListRefs = (output: unknown) => {
  const listed = listedConversations(output);

  return {
    circleIds: Array.map(listed, ({ circle }) => circle.id),
    ids: Array.map(listed, ({ id }) => id),
  };
};

export const conversationListContent = ({ output }: StoryReadContentOptions) => ({
  ...NO_READ_CONTENT,
  postIds: conversationListRefs(output).ids,
});

const listedDraft = (
  facts: StoryReadFactsBundle,
  { id, title, summary, card }: ListedConversation,
) =>
  Option.match(Option.fromNullable(card), {
    onSome: (line) =>
      Option.flatMap(HashMap.get(facts.cards, id), withExcerpt(cardExcerpt(title, line))),
    onNone: () =>
      markdownDraft(
        HashMap.get(facts.messages, id),
        joinSentences([title, ...Option.toArray(Option.fromNullable(summary))]),
      ),
  });

export const applyConversationList = Effect.fn("stories.write.read.conversations")(function* ({
  output,
  facts,
  scope,
}: ApplyReadOptions) {
  const decoded = decodeRead(ConversationListOutput)(output);

  if (Option.isNone(decoded)) return UNREADABLE_READ;

  const visible = Array.filter(listedConversations(output), ({ circle }) =>
    circleCovered(facts, scope, circle.id),
  );
  const conversations = yield* Effect.forEach(visible, (listed) =>
    keyRecord(scope, listed, listedDraft(facts, listed)),
  );

  return { ...decoded.value, conversations };
});
