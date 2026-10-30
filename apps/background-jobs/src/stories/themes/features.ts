import type { StorySourceKind } from "@reintersect/database/generatedClient";
import type { EdgeSignals, StoryExplicitLinkKind } from "./types.ts";
import { type Prisma, PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, HashSet, Option } from "effect";
import { storyEmbeddingModel } from "#stories/config";
import { STORY_EMBEDDING_DIMENSIONS } from "./types.ts";

const EDGE_UNIT_SELECT = {
  sourceKey: true,
  kind: true,
  sourceId: true,
  embedding: true,
  embeddingModel: true,
  participantIds: true,
  entityKeys: true,
  resourceKeys: true,
  startedAt: true,
  lastActivityAt: true,
} satisfies Prisma.StoryUnitSelect;

type EdgeUnitRow = Prisma.StoryUnitGetPayload<{ select: typeof EDGE_UNIT_SELECT }>;

export interface LoadEdgeSignalsOptions {
  readonly organizationId: string;
  readonly roomKey: string;
  readonly unitKeys: ReadonlyArray<string>;
}

interface LinkEndpoints {
  readonly kind: StoryExplicitLinkKind;
  readonly source: Option.Option<string>;
  readonly target: Option.Option<string>;
}

const unitKeysOfKind = (rows: ReadonlyArray<EdgeUnitRow>, kind: StorySourceKind) => {
  const keys = HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      Option.liftPredicate([row.sourceId, row.sourceKey] as const, () => row.kind === kind),
    ),
  );

  return {
    ids: Array.fromIterable(HashMap.keys(keys)),
    keyOf: (id: string | null) =>
      Option.flatMap(Option.fromNullable(id), (present) => HashMap.get(keys, present)),
  };
};

const explicitLink = ({ kind, source, target }: LinkEndpoints) =>
  Option.map(Option.all({ source, target }), (endpoints) => ({ kind, ...endpoints }));

const whenPresent = <A, E, R>(
  idLists: ReadonlyArray<ReadonlyArray<string>>,
  query: Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.if(
    Array.every(idLists, (ids) => Array.isNonEmptyReadonlyArray(ids)),
    { onTrue: () => query, onFalse: () => Effect.succeed(Array.empty<A>()) },
  );

export const loadEdgeSignals = Effect.fn("stories.themes.edgeSignals")(function* ({
  organizationId,
  roomKey,
  unitKeys,
}: LoadEdgeSignalsOptions) {
  const db = yield* PrismaService;
  const model = yield* storyEmbeddingModel;

  const rows = yield* whenPresent(
    [unitKeys],
    db.storyUnit.findMany({
      where: {
        organizationId,
        roomKey,
        sourceKey: { in: Array.fromIterable(HashSet.fromIterable(unitKeys)) },
      },
      select: EDGE_UNIT_SELECT,
    }),
  );
  const posts = unitKeysOfKind(rows, "conversation");
  const calls = unitKeysOfKind(rows, "call");
  const agentChats = unitKeysOfKind(rows, "agentChat");

  const postLinks = yield* whenPresent(
    [posts.ids],
    db.postLink.findMany({
      where: {
        organizationId,
        kind: { in: ["mention", "similar"] },
        dismissedAt: null,
        fromPostId: { in: posts.ids },
        toPostId: { in: posts.ids },
      },
      select: { fromPostId: true, toPostId: true, kind: true, score: true },
    }),
  );
  const callTopics = yield* whenPresent(
    [posts.ids, calls.ids],
    db.teamMessageBoardPostEvent.findMany({
      where: { kind: "callTopic", rootPostId: { in: posts.ids }, callId: { in: calls.ids } },
      select: { rootPostId: true, callId: true },
    }),
  );
  const initiated = yield* whenPresent(
    [posts.ids, agentChats.ids],
    db.memberAgentConversation.findMany({
      where: { id: { in: agentChats.ids }, initiatedFromPostId: { in: posts.ids } },
      select: { id: true, initiatedFromPostId: true },
    }),
  );
  const merged = yield* whenPresent(
    [posts.ids],
    db.teamMessageBoardPost.findMany({
      where: { id: { in: posts.ids }, mergedIntoPostId: { in: posts.ids } },
      select: { id: true, mergedIntoPostId: true },
    }),
  );
  const overlaps = yield* whenPresent(
    [posts.ids],
    db.proactiveMessage.findMany({
      where: {
        kind: "overlap",
        dismissedAt: null,
        OR: [{ feedback: null }, { feedback: { not: "unhelpful" } }],
        postId: { in: posts.ids },
        relatedPostId: { in: posts.ids },
      },
      select: { postId: true, relatedPostId: true },
    }),
  );

  const [mentions, similarLinks] = Array.partition(postLinks, (link) => link.kind === "similar");

  const explicit = Array.filterMap(
    [
      ...Array.map(mentions, (link) => ({
        kind: "mention" as const,
        source: posts.keyOf(link.fromPostId),
        target: posts.keyOf(link.toPostId),
      })),
      ...Array.map(callTopics, (event) => ({
        kind: "callTopic" as const,
        source: calls.keyOf(event.callId),
        target: posts.keyOf(event.rootPostId),
      })),
      ...Array.map(initiated, (chat) => ({
        kind: "initiatedFrom" as const,
        source: agentChats.keyOf(chat.id),
        target: posts.keyOf(chat.initiatedFromPostId),
      })),
      ...Array.map(merged, (post) => ({
        kind: "merged" as const,
        source: posts.keyOf(post.id),
        target: posts.keyOf(post.mergedIntoPostId),
      })),
      ...Array.map(overlaps, (note) => ({
        kind: "overlap" as const,
        source: posts.keyOf(note.postId),
        target: posts.keyOf(note.relatedPostId),
      })),
    ],
    explicitLink,
  );

  const similar = Array.filterMap(similarLinks, (link) =>
    Option.all({
      source: posts.keyOf(link.fromPostId),
      target: posts.keyOf(link.toPostId),
      score: Option.fromNullable(link.score),
    }),
  );

  return {
    units: Array.map(rows, (row) => ({
      unitKey: row.sourceKey,
      embedding: Option.liftPredicate(
        row.embedding,
        (vector) => row.embeddingModel === model && vector.length === STORY_EMBEDDING_DIMENSIONS,
      ),
      participantIds: row.participantIds,
      entityKeys: row.entityKeys,
      resourceKeys: row.resourceKeys,
      startedAt: row.startedAt,
      lastActivityAt: row.lastActivityAt,
    })),
    explicit,
    similar,
  } satisfies EdgeSignals;
});
