import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  agentMessagePermalink,
  CurrentUser,
  MeilisearchService,
  searchAgentMessages,
} from "@reintersect/effect/services";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { agentMessagesAccess, circleSlugsForPosts } from "#ai/tools/conversationAccess";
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
    "Find earlier conversations: your own chats with this person, chats shared with them, and Circle conversations they can read. Use it when a question sounds like one they've asked before, when they say they discussed something with you or with the team earlier, or when you need what was said rather than what was remembered. Write the query the way they'd have said it. Each hit gives you the conversation, the date, the matching passage and a link; open one with ReadConversation when you need the surrounding messages. It only reads, so use it freely, and when a question matches an earlier one, link that conversation in your answer rather than saying you searched.",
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
      Schema.Literal("agent", "post").pipe(
        Schema.annotations({
          description:
            "Narrow to one kind of conversation: agent for chats with you, post for Circle conversations. Leave it out to search both.",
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
        kind: Schema.Literal("agent", "post"),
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

  const hits = yield* withSafeToolFailure(
    searchAgentMessages({
      access,
      circleId: presentArgument(circleId),
      keywordOnly: dev,
      kind,
      limit: limit ?? DEFAULT_LIMIT,
      query,
      ...bounds,
    }),
  );
  const slugs = yield* circleSlugsForPosts(
    Array.filterMap(hits, (hit) =>
      hit.kind === "post" ? Option.some(hit.conversationId) : Option.none(),
    ),
  );

  return {
    hits: Array.map(hits, (hit) => ({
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
    })),
  };
});
