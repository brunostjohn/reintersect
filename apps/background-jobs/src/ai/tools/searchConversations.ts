import type { EffectToolFn } from "@reintersect/effect/ai";
import type { AgentMessageHit, CallHit } from "@reintersect/effect/services";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  agentMessagePermalink,
  CurrentUser,
  callHitPermalink,
  MeilisearchService,
  searchAgentMessages,
  searchCalls,
} from "@reintersect/effect/services";
import { Array, Effect, HashMap, HashSet, Option, Order, pipe, Schema } from "effect";
import { callerChatReaders } from "#ai/tools/audience";
import { agentChatsEveryReaderReads } from "#ai/tools/chatReaders";
import {
  agentMessagesAccess,
  callRecapTargets,
  circleSlugsForPosts,
} from "#ai/tools/conversationAccess";
import {
  optionalArgument,
  presentArgument,
  ToolExecutionFailedError,
  withSafeToolFailure,
} from "#ai/tools/lib";
import { memberTimeZones, observedOnFor } from "#memory/observedOn";

const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 20;
const QUERY_MAX_CHARS = 400;

const QUERY_DESCRIPTION = "What you are looking for, written the way they would have said it.";
const LOCAL_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const WALL_CLOCK_LENGTH = 19;
const SECONDS_PER_DAY = 86_400;
const MILLIS_PER_SECOND = 1000;

export const SearchConversations = Tool.make("SearchConversations", {
  description:
    "Find earlier conversations: your own chats with this person, chats shared with them, Circle conversations they can read, and what was said or written on calls in their Circles. Use it when a question sounds like one they've asked before, when they say they discussed something with you or with the team earlier, or when you need what was said rather than what was remembered. Write the query the way they'd have said it. Each hit gives you the conversation, the date, the matching passage and a link. Open Circle conversations and agent chats with ReadConversation, using position { kind: \"around\", messageId: hit.messageId }; limit sets the window size, 20 by default and up to 50. For a call hit, use its conversationId as the call id with GetCall, then read a matching transcript segment with ReadCallTranscript or its chat with ReadCallChat. It only reads, so use it freely, and when a question matches an earlier one, link that conversation in your answer rather than saying you searched.",
  parameters: {
    query: Schema.Trim.pipe(
      Schema.nonEmptyString(),
      Schema.maxLength(QUERY_MAX_CHARS),
      Schema.annotations({
        description: QUERY_DESCRIPTION,
        jsonSchema: { type: "string", description: QUERY_DESCRIPTION },
      }),
    ),
    kind: Schema.optional(
      Schema.Literal("agent", "post", "call").pipe(
        Schema.annotations({
          description:
            "Narrow to one kind of conversation: agent for chats with you, post for Circle conversations, call for what was said on a call. Leave it out to search them all.",
        }),
      ),
    ),
    circleId: optionalArgument(
      Schema.String,
      "Only return conversations in this Circle. GetCircles lists the ones they can see. Leave it out to search everything they can read.",
    ),
    from: optionalArgument(
      Schema.String.pipe(Schema.pattern(LOCAL_DAY_PATTERN)),
      "Only return messages written on this day or later, as YYYY-MM-DD in their own day, such as 2026-09-01.",
    ),
    to: optionalArgument(
      Schema.String.pipe(Schema.pattern(LOCAL_DAY_PATTERN)),
      "Only return messages written on this day or earlier, as YYYY-MM-DD in their own day, such as 2026-09-16.",
    ),
    limit: Schema.optional(
      Schema.Int.pipe(
        Schema.between(1, MAX_LIMIT),
        Schema.annotations({
          description: `How many conversations to return, 1 to ${MAX_LIMIT}. Defaults to ${DEFAULT_LIMIT}.`,
        }),
      ),
    ),
  },
  success: Schema.Struct({
    hits: Schema.Array(
      Schema.Struct({
        conversationId: Schema.String,
        messageId: Schema.String,
        kind: Schema.Literal("agent", "post", "call"),
        title: Schema.String,
        date: Schema.Date,
        snippet: Schema.String,
        permalink: Schema.optional(Schema.String),
      }),
    ),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [CurrentUser, PrismaService, MeilisearchService],
})
  .annotate(Tool.Title, "Search Conversations")
  .annotate(InvocationStatus, {
    invoking: "Searching conversations",
    invoked: "Searched conversations",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const dayStartEpochSeconds = (day: string, timeZone: string | undefined) => {
  const utcMidnight = new Date(`${day}T00:00:00Z`);
  const wallClock = `${observedOnFor(utcMidnight, timeZone).slice(0, WALL_CLOCK_LENGTH)}Z`;
  const offsetMillis = Date.parse(wallClock) - utcMidnight.getTime();

  return Math.floor((utcMidnight.getTime() - offsetMillis) / MILLIS_PER_SECOND);
};

interface DayBoundsOptions {
  readonly from?: string;
  readonly to?: string;
}

const dayBounds = Effect.fn("ai.SearchConversations.dayBounds")(function* ({
  from,
  to,
}: DayBoundsOptions) {
  if (from === undefined && to === undefined) return {};

  const user = yield* CurrentUser;
  const zones = yield* withSafeToolFailure(
    memberTimeZones({ memberIds: [user.memberId], organizationId: user.orgId }),
  );
  const timeZone = Option.getOrUndefined(HashMap.get(zones, user.memberId));

  return {
    ...(from === undefined ? {} : { fromEpoch: dayStartEpochSeconds(from, timeZone) }),
    ...(to === undefined
      ? {}
      : { toEpoch: dayStartEpochSeconds(to, timeZone) + SECONDS_PER_DAY - 1 }),
  };
});

interface RankedHit {
  readonly hit: Tool.Success<typeof SearchConversations>["hits"][number];
  readonly score: number;
}

interface EpochBounds {
  readonly fromEpoch?: number;
  readonly toEpoch?: number;
}

const millisecondBounds = ({ fromEpoch, toEpoch }: EpochBounds) => ({
  ...(fromEpoch === undefined ? {} : { fromMs: fromEpoch * MILLIS_PER_SECOND }),
  ...(toEpoch === undefined ? {} : { toMs: (toEpoch + 1) * MILLIS_PER_SECOND - 1 }),
});

const byScore = Order.mapInput(Order.reverse(Order.number), ({ score }: RankedHit) => score);

const rankedMessageHits = Effect.fn("ai.SearchConversations.messageHits")(function* (
  hits: ReadonlyArray<AgentMessageHit>,
) {
  const slugs = yield* circleSlugsForPosts(
    Array.filterMap(hits, (hit) =>
      hit.kind === "post" ? Option.some(hit.conversationId) : Option.none(),
    ),
  );

  return Array.map(
    hits,
    (hit): RankedHit => ({
      score: hit.score,
      hit: {
        conversationId: hit.conversationId,
        messageId: hit.messageId,
        kind: hit.kind,
        title: hit.title,
        date: new Date(hit.date * MILLIS_PER_SECOND),
        snippet: hit.snippet,
        permalink: Option.getOrUndefined(
          agentMessagePermalink({
            conversationId: hit.conversationId,
            kind: hit.kind,
            messageId: hit.messageId,
            parentReplyId: hit.parentReplyId,
            teamSlug: Option.getOrNull(HashMap.get(slugs, hit.conversationId)),
          }),
        ),
      },
    }),
  );
});

const everyReaderHits = Effect.fn("ai.SearchConversations.everyReaderHits")(function* (
  hits: ReadonlyArray<AgentMessageHit>,
) {
  const readers = yield* callerChatReaders;

  if (Option.isNone(readers)) return hits;

  const covered = yield* agentChatsEveryReaderReads({
    chat: readers.value,
    conversationIds: Array.filterMap(hits, (hit) =>
      hit.kind === "agent" ? Option.some(hit.conversationId) : Option.none(),
    ),
  });

  return Array.filter(
    hits,
    (hit) => hit.kind !== "agent" || HashSet.has(covered, hit.conversationId),
  );
});

const rankedCallHits = Effect.fn("ai.SearchConversations.callHits")(function* (
  hits: ReadonlyArray<CallHit>,
) {
  const targets = yield* callRecapTargets(Array.map(hits, ({ callId }) => callId));

  return Array.filterMap(hits, (hit) =>
    Option.map(
      HashMap.get(targets, hit.callId),
      (target): RankedHit => ({
        score: hit.score,
        hit: {
          conversationId: hit.callId,
          messageId: hit.documentId,
          kind: "call",
          title: hit.title,
          date: new Date(hit.date),
          snippet: hit.snippet,
          permalink: callHitPermalink({ ...hit, ...target }),
        },
      }),
    ),
  );
});

export const SearchConversationsLive = Effect.fn("ai.SearchConversationsLive")(function* ({
  query,
  kind,
  circleId,
  from,
  to,
  limit,
}: Tool.Parameters<typeof SearchConversations>): EffectToolFn<typeof SearchConversations> {
  const access = yield* agentMessagesAccess();
  const bounds = yield* dayBounds({ from, to });

  const pageSize = limit ?? DEFAULT_LIMIT;
  const scope = { circleId: presentArgument(circleId), keywordOnly: dev, limit: pageSize, query };
  const [messages, calls] = yield* withSafeToolFailure(
    Effect.all(
      [
        kind === "call"
          ? Effect.succeed(Array.empty<AgentMessageHit>())
          : searchAgentMessages({ access, kind, ...scope, ...bounds }),
        kind === "agent" || kind === "post"
          ? Effect.succeed(Array.empty<CallHit>())
          : searchCalls({ access, ...scope, ...millisecondBounds(bounds) }),
      ],
      { concurrency: 2 },
    ),
  );
  const readable = yield* withSafeToolFailure(everyReaderHits(messages));
  const ranked = [...(yield* rankedMessageHits(readable)), ...(yield* rankedCallHits(calls))];

  return {
    hits: pipe(
      Array.sort(ranked, byScore),
      Array.take(pageSize),
      Array.map(({ hit }) => hit),
    ),
  };
});
