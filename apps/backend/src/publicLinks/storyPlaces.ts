import type { PurgeEvidenceRef } from "@reintersect/story-doc";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashSet, Option, Order, Record } from "effect";
import { VISIBLE_MESSAGE_WHERE } from "#publicLinks/snapshot/chatRows";
import { fileKey, storyKey } from "#publicLinks/snapshot/storyKeys";

export interface PlacedRef {
  readonly key: string;
  readonly teamId: string | null;
  readonly agentConversationId: string | null;
}

interface PlaceOptions {
  readonly kind: PurgeEvidenceRef["kind"];
  readonly id: string;
}

interface DecisionRow {
  readonly id: string;
  readonly postId: string;
  readonly createdAt: Date;
}

const idsOf = (refs: ReadonlyArray<PurgeEvidenceRef>, kind: PurgeEvidenceRef["kind"]) =>
  Array.dedupe(
    Array.filterMap(refs, (ref) => Option.liftPredicate(ref.id, () => ref.kind === kind)),
  );

const whenAny = <A, E, R>(
  ids: Array<string>,
  load: (present: Array<string>) => Effect.Effect<Array<A>, E, R>,
) => (Array.isNonEmptyArray(ids) ? load(ids) : Effect.succeed(Array.empty<A>()));

const inCircle = ({ kind, id }: PlaceOptions, teamId: string | null) => ({
  key: storyKey({ kind, id }),
  teamId,
  agentConversationId: null,
});

const inAgentChat = ({ kind, id }: PlaceOptions, conversationId: string) => ({
  key: storyKey({ kind, id }),
  teamId: null,
  agentConversationId: conversationId,
});

const NEWEST_FIRST = Order.reverse(
  Order.combine(
    Order.mapInput(Order.Date, ({ createdAt }: DecisionRow) => createdAt),
    Order.mapInput(Order.string, ({ id }: DecisionRow) => id),
  ),
);

const latestPerPost = (rows: ReadonlyArray<DecisionRow>) =>
  HashSet.fromIterable(
    Array.filterMap(Record.values(Array.groupBy(rows, ({ postId }) => postId)), (group) =>
      Option.map(Array.head(Array.sort(group, NEWEST_FIRST)), ({ id }) => id),
    ),
  );

const loadRemovedDecisionIds = Effect.fn("publicLinks.story.removedDecisions")(function* (
  postIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(postIds)) return HashSet.empty<string>();

  const decisions = yield* db.teamMessageBoardPostDecision.findMany({
    where: { postId: { in: Array.dedupe(postIds) } },
    select: { id: true, postId: true, createdAt: true },
  });

  return latestPerPost(decisions);
});

export interface LoadStoryPlacesOptions {
  readonly organizationId: string;
  readonly refs: ReadonlyArray<PurgeEvidenceRef>;
}

export const loadStoryPlaces = Effect.fn("publicLinks.story.places")(function* ({
  organizationId,
  refs,
}: LoadStoryPlacesOptions) {
  const db = yield* PrismaService;

  const agentChat = { organizationId, deletedAt: null };
  const agentMessageIds = idsOf(refs, "agentMessage");
  const messageIds = idsOf(refs, "chatMessage");
  const postIds = idsOf(refs, "conversation");

  const [messages, posts, decisions, calls, events, answers, chats, tombstones] = yield* Effect.all(
    [
      whenAny(messageIds, (ids) =>
        db.teamMessageBoardPostComment.findMany({
          where: { id: { in: ids }, team: { orgId: organizationId }, ...VISIBLE_MESSAGE_WHERE },
          select: { id: true, teamId: true },
        }),
      ),
      whenAny(postIds, (ids) =>
        db.teamMessageBoardPost.findMany({
          where: { id: { in: ids }, team: { orgId: organizationId }, mergedIntoPostId: null },
          select: { id: true, teamId: true },
        }),
      ),
      whenAny(idsOf(refs, "decision"), (ids) =>
        db.teamMessageBoardPostDecision.findMany({
          where: { id: { in: ids }, post: { team: { orgId: organizationId } } },
          select: {
            id: true,
            postId: true,
            post: { select: { teamId: true, currentDecisionId: true } },
          },
        }),
      ),
      whenAny(idsOf(refs, "call"), (ids) =>
        db.call.findMany({
          where: { id: { in: ids }, organizationId, recapDeletedAt: null },
          select: { id: true, teamId: true },
        }),
      ),
      whenAny(agentMessageIds, (ids) =>
        db.memberAgentConversationEvent.findMany({
          where: { id: { in: ids }, conversation: agentChat },
          select: { id: true, conversationId: true },
        }),
      ),
      whenAny(agentMessageIds, (ids) =>
        db.memberAgentConversationAssistantMessage.findMany({
          where: { id: { in: ids }, conversation: agentChat },
          select: { id: true, conversationId: true },
        }),
      ),
      whenAny(idsOf(refs, "agentChat"), (ids) =>
        db.memberAgentConversation.findMany({
          where: { id: { in: ids }, ...agentChat, parentId: null },
          select: { id: true },
        }),
      ),
      whenAny([...messageIds, ...postIds], (ids) =>
        db.structuringTombstone.findMany({
          where: {
            organizationId,
            entityId: { in: ids },
            kind: { in: ["message", "conversation"] },
          },
          select: { entityId: true },
        }),
      ),
    ],
    { concurrency: 4 },
  );
  const removed = yield* loadRemovedDecisionIds(
    Array.filterMap(decisions, ({ postId, post }) =>
      Option.liftPredicate(postId, () => post.currentDecisionId === null),
    ),
  );
  const tombstoned = HashSet.fromIterable(Array.map(tombstones, ({ entityId }) => entityId));
  const kept = <A extends { readonly id: string }>(rows: ReadonlyArray<A>) =>
    Array.filter(rows, ({ id }) => !HashSet.has(tombstoned, id));

  return [
    ...Array.map(kept(messages), ({ id, teamId }) => inCircle({ kind: "chatMessage", id }, teamId)),
    ...Array.map(kept(posts), ({ id, teamId }) => inCircle({ kind: "conversation", id }, teamId)),
    ...Array.filterMap(decisions, ({ id, post }) =>
      Option.liftPredicate(
        inCircle({ kind: "decision", id }, post.teamId),
        () => post.currentDecisionId !== null || !HashSet.has(removed, id),
      ),
    ),
    ...Array.map(calls, ({ id, teamId }) => inCircle({ kind: "call", id }, teamId)),
    ...Array.map([...events, ...answers], ({ id, conversationId }) =>
      inAgentChat({ kind: "agentMessage", id }, conversationId),
    ),
    ...Array.map(chats, ({ id }) => inAgentChat({ kind: "agentChat", id }, id)),
  ];
});

export interface LoadLiveFileKeysOptions {
  readonly organizationId: string;
  readonly fileIds: ReadonlyArray<string>;
}

export const loadLiveFileKeys = Effect.fn("publicLinks.story.liveFiles")(function* ({
  organizationId,
  fileIds,
}: LoadLiveFileKeysOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(fileIds)) return HashSet.empty<string>();

  const files = yield* db.fileUpload.findMany({
    where: { id: { in: Array.dedupe(fileIds) }, status: "Uploaded", member: { organizationId } },
    select: { id: true },
  });

  return HashSet.fromIterable(Array.map(files, ({ id }) => fileKey(id)));
});
