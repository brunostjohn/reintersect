import type { ActivitySubjectContext } from "@reintersect/effect/schema";
import type { ActivityFacts } from "#lib/notifications/types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { decodeUlidTime } from "@reintersect/database/ulid";
import { Array, Effect, HashMap, HashSet, Option, Schema } from "effect";
import { loadActivityFacts } from "#lib/notifications/activityFacts";
import { conversationPaneViewerIds } from "#notifications/circleChat/viewers";

export interface ConversationSnapshot {
  readonly readThroughKey: string | null;
  readonly repliedThroughKey: string | null;
  readonly readAt: number | null;
  readonly repliedAt: number | null;
}

const EMPTY_SNAPSHOT: ConversationSnapshot = {
  readThroughKey: null,
  repliedThroughKey: null,
  readAt: null,
  repliedAt: null,
};

const LatestRepliesSchema = Schema.Array(
  Schema.Struct({ id: Schema.String, memberId: Schema.String }),
);

interface ConversationSnapshotsOptions {
  readonly postId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const conversationSnapshots = Effect.fn("activity.signals.conversationSnapshots")(
  function* ({ postId, memberIds }: ConversationSnapshotsOptions) {
    const db = yield* PrismaService;

    if (Array.isEmptyReadonlyArray(memberIds)) return HashMap.empty<string, ConversationSnapshot>();

    const subscribers = yield* db.teamMessageBoardPostSubscriber.findMany({
      where: { postId, teamMember: { memberId: { in: [...memberIds] } } },
      select: { lastSeenActivityId: true, teamMember: { select: { memberId: true } } },
    });
    const replyRows = yield* db.$queryRaw(Prisma.sql`
      SELECT DISTINCT ON (actor."memberId") event."id", actor."memberId"
      FROM "TeamMessageBoardPostEvent" AS event
      JOIN "TeamMessageBoardPostComment" AS reply ON reply."id" = event."replyId"
      JOIN "Actor" AS actor ON actor."id" = reply."authorId"
      WHERE event."rootPostId" = ${postId}
        AND event."kind" = 'reply'
        AND actor."memberId" = ANY(${[...memberIds]}::text[])
      ORDER BY actor."memberId", event."id" DESC
    `);
    const replies = yield* Schema.decodeUnknown(LatestRepliesSchema)(replyRows).pipe(Effect.orDie);
    const readBy = HashMap.fromIterable(
      Array.map(
        subscribers,
        ({ lastSeenActivityId, teamMember }) => [teamMember.memberId, lastSeenActivityId] as const,
      ),
    );
    const repliedBy = HashMap.fromIterable(
      Array.map(replies, ({ id, memberId }) => [memberId, id] as const),
    );

    return HashMap.fromIterable(
      Array.map(memberIds, (memberId) => {
        const readThroughKey = Option.getOrNull(
          Option.flatMap(HashMap.get(readBy, memberId), Option.fromNullable),
        );
        const repliedThroughKey = Option.getOrNull(HashMap.get(repliedBy, memberId));

        return [
          memberId,
          {
            readThroughKey,
            repliedThroughKey,
            readAt: readThroughKey === null ? null : decodeUlidTime(readThroughKey),
            repliedAt: repliedThroughKey === null ? null : decodeUlidTime(repliedThroughKey),
          } satisfies ConversationSnapshot,
        ] as const;
      }),
    );
  },
);

export const snapshotOf = (
  snapshots: HashMap.HashMap<string, ConversationSnapshot>,
  memberId: string,
) => Option.getOrElse(HashMap.get(snapshots, memberId), () => EMPTY_SNAPSHOT);

export const contextOfFacts = (facts: ActivityFacts): ActivitySubjectContext => ({
  circleId: Option.getOrNull(facts.circleId),
  cardId: Option.getOrNull(facts.cardId),
  title: Option.getOrNull(facts.title),
  titleByMachine: facts.titleByMachine,
  agentKind: Option.getOrNull(facts.agentKind),
});

export const conversationFacts = (postId: string) =>
  loadActivityFacts("conversationParticipants", { postId });

export const conversationWatchers = (postId: string) =>
  Effect.map(conversationPaneViewerIds(postId), (viewers) => Array.fromIterable(viewers));

export interface ConversationAudience {
  readonly organizationId: string;
  readonly facts: ActivityFacts;
  readonly snapshots: HashMap.HashMap<string, ConversationSnapshot>;
  readonly watchingMemberIds: ReadonlyArray<string>;
}

interface LoadConversationAudienceOptions {
  readonly postId: string;
  readonly memberIds: ReadonlyArray<string>;
}

export const loadConversationAudience = Effect.fn("activity.signals.conversationAudience")(
  function* ({ postId, memberIds }: LoadConversationAudienceOptions) {
    const db = yield* PrismaService;

    const post = yield* db.teamMessageBoardPost.findUnique({
      where: { id: postId },
      select: { team: { select: { orgId: true } } },
    });

    if (post === null) return Option.none<ConversationAudience>();

    const facts = yield* conversationFacts(postId);
    const snapshots = yield* conversationSnapshots({ postId, memberIds });
    const watchers = yield* conversationWatchers(postId);

    return Option.some<ConversationAudience>({
      organizationId: post.team.orgId,
      facts,
      snapshots,
      watchingMemberIds: Array.filter(watchers, (memberId) => Array.contains(memberIds, memberId)),
    });
  },
);

export const isParticipant = (facts: ActivityFacts, memberId: string) =>
  HashSet.has(HashSet.fromIterable(facts.participantIds), memberId);

export interface ConversationAuthor {
  readonly memberId: string | null;
  readonly kind: string;
}

interface ConversationActorOptions {
  readonly postId: string;
  readonly author: ConversationAuthor;
}

export const conversationActorId = Effect.fn("activity.signals.conversationActor")(function* ({
  postId,
  author,
}: ConversationActorOptions) {
  if (author.kind !== "agent") return author.memberId;

  const db = yield* PrismaService;

  const opener = yield* db.teamMessageBoardPostEvent.findFirst({
    where: { rootPostId: postId, reply: { author: { memberId: { not: null } } } },
    orderBy: { id: "asc" },
    select: { reply: { select: { author: { select: { memberId: true } } } } },
  });

  return opener?.reply?.author.memberId ?? null;
});
