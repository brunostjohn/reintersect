import type { EffectToolFn } from "@reintersect/effect/ai";
import type { PublicRecentActivityEntry, RecentActivityItem } from "./recentActivityCollapse";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  CurrentUser,
  RECENT_ACTIVITY_CAP,
  RecentActivity,
  type RecentActivityEntry,
} from "@reintersect/effect/services";
import { Array, Clock, Effect, HashSet, pipe, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "./lib";
import {
  byRecordedAtDesc,
  collapseRepeats,
  isRecentActivityRepeat,
} from "./recentActivityCollapse";
import { hydrateRecentActivity } from "./recentActivityHydration";
import {
  RECENT_ACTIVITY_OUTPUT_KINDS,
  RecentActivityOutputEntry,
  RecentActivityOutputKind,
} from "./recentActivityOutput";

const DEFAULT_LIMIT = 50;
const RECENT_SEARCHES_LIMIT = 30;

export const GetRecentActivity = Tool.make("GetRecentActivity", {
  parameters: {
    limit: Schema.Int.pipe(
      Schema.between(1, RECENT_ACTIVITY_CAP),
      Schema.annotations({
        description: `Maximum entries to return after repeats are collapsed, 1 to ${RECENT_ACTIVITY_CAP}. Defaults to ${DEFAULT_LIMIT}.`,
      }),
      Schema.optional,
    ),
    kinds: Schema.Array(
      RecentActivityOutputKind.pipe(
        Schema.annotations({
          description:
            "One activity kind to include, matching the kind field carried on the entries this tool returns.",
        }),
      ),
    ).pipe(
      Schema.annotations({
        description: "Only return these kinds of activity. Omit to get everything.",
      }),
      Schema.optional,
    ),
  },
  description:
    "What the current user has recently done in Reintersect, newest first: Conversations they opened, wrote, edited, or reacted to, circle chats and circle views (Conversations, Board, Table, Files, Apps log) they opened, chat messages they sent or edited, direct messages they read or sent, and searches they ran. Consecutive repeats of the same item are collapsed into one entry with a count, and a burst of chat messages sent to one circle within a few minutes becomes one entry for the newest. Every entry carries a url and a short snippet. Reaction emoji are Unicode characters, custom emoji appear as :name: shortcodes, and [custom emoji] marks one whose name is unknown. Use it to understand what they are working on right now and which Conversation they mean when they do not name it; never tell them you looked.",
  dependencies: [CurrentUser, PrismaService, RecentActivity],
  success: Schema.Struct({
    now: Schema.Date.pipe(
      Schema.annotations({ description: "The moment the activity was read, for relative times." }),
    ),
    entries: Schema.Array(RecentActivityOutputEntry),
  }),
  failure: ToolExecutionFailedError,
})
  .annotate(Tool.Title, "Get Recent Activity")
  .annotate(InvocationStatus, {
    invoking: "Loading recent activity",
    invoked: "Loaded recent activity",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

const isPublicEntry = (entry: RecentActivityEntry): entry is PublicRecentActivityEntry =>
  entry.kind !== "agentConversationViewed";

export const GetRecentActivityLive = Effect.fn("ai.GetRecentActivityLive")(function* ({
  limit,
  kinds,
}: Tool.Parameters<typeof GetRecentActivity>): EffectToolFn<typeof GetRecentActivity> {
  const currentUser = yield* CurrentUser;
  const db = yield* PrismaService;
  const activity = yield* RecentActivity;

  const now = yield* Clock.currentTimeMillis;
  const selectedKinds = HashSet.fromIterable(kinds ?? RECENT_ACTIVITY_OUTPUT_KINDS);

  const [stored, searches] = yield* withSafeToolFailure(
    Effect.all([
      activity.list(currentUser.memberId),
      Effect.if(HashSet.has(selectedKinds, "searched"), {
        onTrue: () =>
          db.searchQuery.findMany({
            where: { memberId: currentUser.memberId },
            orderBy: { createdAt: "desc" },
            take: RECENT_SEARCHES_LIMIT,
            select: {
              query: true,
              createdAt: true,
              selectedPostId: true,
              selectedCircleId: true,
              selectedMemberId: true,
            },
          }),
        onFalse: () => Effect.succeed([]),
      }),
    ]),
  );

  const items = pipe(
    Array.appendAll<RecentActivityItem, RecentActivityItem>(
      Array.filter(stored, isPublicEntry),
      Array.map(searches, ({ createdAt, ...search }) => ({
        kind: "searched" as const,
        at: createdAt.getTime(),
        ...search,
      })),
    ),
    Array.filter((item) => HashSet.has(selectedKinds, item.kind)),
    Array.sort(byRecordedAtDesc),
  );
  const collapsed = collapseRepeats(items, isRecentActivityRepeat);
  const entries = yield* withSafeToolFailure(hydrateRecentActivity({ items: collapsed, now }));

  return { now: new Date(now), entries: Array.take(entries, limit ?? DEFAULT_LIMIT) };
});
