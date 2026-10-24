import type { Prisma } from "@reintersect/database/generatedClient";
import type { ScheduleProfileRefreshOptions } from "#memory/scheduling";
import type { SearchSyncSchedulerService } from "#services/searchSync";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { MeilisearchTest, MeilisearchTestLayer, RedisTestLayer } from "@reintersect/effect/test";
import { REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Context, Effect, Layer, Order, Ref } from "effect";
import { forgetChatPerson } from "#connect/chat/forget";
import {
  appendSourceReply,
  CONNECTION_ID,
  createDiscordOriginPost,
  DISCORD_PEER_ID,
  DISCORD_TEST_NOW,
  DiscordDeliveryTestLayer,
  HOST_PEER_ID,
  setupDiscordConnection,
} from "#connect/discord/testFixtures";
import { insertReactionCopy } from "#connect/reactions/copies";
import { ReactionItem } from "#connect/reactions/types";
import { MemoryScheduling } from "#memory/scheduling";
import { SearchSyncScheduler } from "#services/searchSync";
import { memorySchedulingNoop } from "#testFixtures/memoryScheduling";

class MemorySyncs extends Context.Tag("forget.test/MemorySyncs")<
  MemorySyncs,
  Ref.Ref<ReadonlyArray<ReadonlyArray<string>>>
>() {}

const SearchSyncTestLayer = Layer.effect(
  SearchSyncScheduler,
  Effect.map(
    MemorySyncs,
    (synced): SearchSyncSchedulerService => ({
      scheduleAgentConversationMessagesSync: () => Effect.void,
      schedulePostSync: () => Effect.void,
      schedulePostDecisionSync: () => Effect.void,
      scheduleMemorySync: () => Effect.void,
      scheduleMemoriesSync: (memoryIds) => Ref.update(synced, Array.append(memoryIds)),
      scheduleAssetSync: () => Effect.void,
      scheduleCallTranscriptSync: () => Effect.void,
      scheduleLinkSync: () => Effect.void,
    }),
  ),
).pipe(
  Layer.provideMerge(Layer.effect(MemorySyncs, Ref.make<ReadonlyArray<ReadonlyArray<string>>>([]))),
);

class ProfileRefreshes extends Context.Tag("forget.test/ProfileRefreshes")<
  ProfileRefreshes,
  Ref.Ref<ReadonlyArray<ScheduleProfileRefreshOptions>>
>() {}

const MemorySchedulingTestLayer = Layer.effect(
  MemoryScheduling,
  Effect.map(ProfileRefreshes, (refreshes) => ({
    ...memorySchedulingNoop,
    scheduleProfileRefresh: (options: ScheduleProfileRefreshOptions) =>
      Ref.update(refreshes, Array.append(options)),
  })),
).pipe(
  Layer.provideMerge(
    Layer.effect(ProfileRefreshes, Ref.make<ReadonlyArray<ScheduleProfileRefreshOptions>>([])),
  ),
);

const testLayer = AgentMemory.DefaultWithoutDependencies.pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      DiscordDeliveryTestLayer,
      MeilisearchTestLayer,
      RedisTestLayer,
      MemoryRepositoryAccessAllowAll,
      SearchSyncTestLayer,
      MemorySchedulingTestLayer,
    ),
  ),
);

const ADA = "4001";

const WORKSPACE_REFRESH = {
  bypassThrottle: true,
  organizationId: REINTERSECT_ORG_ID,
  scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
};

const OBSERVED_AT = new Date(DISCORD_TEST_NOW);

type SeedSource = Omit<Prisma.AgentMemoryProvenanceCreateManyInput, "memoryId" | "observedAt">;

const seedMemory = (memoryId: string, sources: ReadonlyArray<SeedSource>) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* db.agentMemory.create({
      data: {
        id: memoryId,
        organizationId: REINTERSECT_ORG_ID,
        scopeKind: "workspace",
        scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
        kind: "knowledge",
        text: "Launch moves to Thursday.",
        contentHash: memoryId,
      },
    });
    yield* db.agentMemoryProvenance.createMany({
      data: Array.map(sources, (source) => ({ ...source, memoryId, observedAt: OBSERVED_AT })),
    });
  });

const seedForgettable = Effect.gen(function* () {
  const db = yield* PrismaService;

  yield* setupDiscordConnection("launch");

  const post = yield* createDiscordOriginPost({
    messageId: "5001",
    authorUserId: ADA,
    authorName: "Ada",
    text: "Launch plan",
  });
  const adaReply = yield* appendSourceReply({
    postId: post.postId,
    text: "Thursday works",
    authorActorId: post.actorId,
  });
  const memberReply = yield* appendSourceReply({ postId: post.postId, text: "Agreed" });
  const replyObject = yield* db.connectObject.create({
    data: {
      connectionId: CONNECTION_ID,
      originPeerId: DISCORD_PEER_ID,
      originRowId: "5002",
      kind: "reply",
      rootObjectId: post.objectId,
      parentObjectId: post.objectId,
    },
    select: { id: true },
  });

  yield* db.connectReplica.createMany({
    data: [
      { objectId: replyObject.id, peerId: DISCORD_PEER_ID, chatMessageId: "5002" },
      { objectId: replyObject.id, peerId: HOST_PEER_ID, commentId: adaReply.commentId },
    ],
  });
  yield* insertReactionCopy({
    id: "forget-ada-reaction",
    item: ReactionItem.Reply({ commentId: memberReply.commentId }),
    actorId: post.actorId,
    emoji: "👍",
    anchor: null,
    createdAt: OBSERVED_AT,
  });
  yield* db.connectChannelMember.create({
    data: {
      peerId: DISCORD_PEER_ID,
      externalUserId: ADA,
      displayName: "Ada",
      avatarUrl: "https://cdn.example/ada.png",
    },
  });
  yield* db.teamConnectionPeer.update({ where: { id: DISCORD_PEER_ID }, data: { rosterCount: 1 } });
  yield* seedMemory("forget-reply-memory", [
    {
      sourceKind: "reply",
      sourceKey: `reply:${adaReply.commentId}`,
      postId: post.postId,
      replyId: adaReply.commentId,
    },
    {
      sourceKind: "connector",
      sourceKey: "connector:linear:ENG-1",
      externalRef: "linear:ENG-1",
      eventId: `reply:${adaReply.commentId}`,
    },
  ]);
  yield* seedMemory("forget-post-memory", [
    { sourceKind: "post", sourceKey: `post:${post.postId}`, postId: post.postId },
  ]);
  yield* seedMemory("forget-shared-memory", [
    {
      sourceKind: "reply",
      sourceKey: `reply:${adaReply.commentId}`,
      postId: post.postId,
      replyId: adaReply.commentId,
    },
    {
      sourceKind: "reply",
      sourceKey: `reply:${memberReply.commentId}`,
      postId: post.postId,
      replyId: memberReply.commentId,
    },
  ]);

  return { post, adaReply, memberReply };
});

const memorySyncBatches = Effect.flatMap(MemorySyncs, Ref.get);

const profileRefreshes = Effect.flatMap(ProfileRefreshes, Ref.get);

const retractedMemoryIds = Effect.gen(function* () {
  const db = yield* PrismaService;

  const retracted = yield* db.agentMemory.findMany({
    where: { retractedReason: "source_removed", supersededAt: { not: null } },
    orderBy: { id: "asc" },
    select: { id: true },
  });

  return Array.map(retracted, ({ id }) => id);
});

const forgetAda = forgetChatPerson({ peerId: DISCORD_PEER_ID, externalUserId: ADA });

describe("forgetChatPerson", () => {
  it.effect(
    "retracts the person's copies, reactions and memories, then forgets the roster row",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        const { post, adaReply, memberReply } = yield* seedForgettable;

        yield* forgetAda;

        const hostReplicas = yield* db.connectReplica.findMany({
          where: { peerId: HOST_PEER_ID },
          select: { state: true },
        });
        const deliveries = yield* db.connectDelivery.findMany({
          where: { sourcePeerId: DISCORD_PEER_ID, op: "delete" },
          orderBy: { id: "asc" },
          select: { targetPeerId: true, objectKind: true, sourceRowId: true, state: true },
        });
        const roster = yield* db.connectChannelMember.findUniqueOrThrow({
          where: { peerId_externalUserId: { peerId: DISCORD_PEER_ID, externalUserId: ADA } },
          select: { state: true, displayName: true, avatarUrl: true, forgottenAt: true },
        });
        const peer = yield* db.teamConnectionPeer.findUniqueOrThrow({
          where: { id: DISCORD_PEER_ID },
          select: { rosterCount: true },
        });

        expect(Array.map(hostReplicas, ({ state }) => state)).toEqual(["retracted", "retracted"]);
        expect(
          yield* db.teamMessageBoardPost.findUnique({ where: { id: post.postId } }),
          "the conversation keeps the member's reply under a tombstone",
        ).not.toBeNull();
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({ where: { id: adaReply.commentId } }),
        ).toBeNull();
        expect(
          yield* db.teamMessageBoardPostComment.findUnique({
            where: { id: memberReply.commentId },
          }),
        ).not.toBeNull();
        expect(
          yield* db.teamMessageBoardPostCommentReaction.count({ where: { actorId: post.actorId } }),
        ).toBe(0);
        expect(deliveries).toEqual([
          {
            targetPeerId: HOST_PEER_ID,
            objectKind: "reply",
            sourceRowId: "5002",
            state: "delivered",
          },
          {
            targetPeerId: HOST_PEER_ID,
            objectKind: "post",
            sourceRowId: "5001",
            state: "delivered",
          },
        ]);
        expect(yield* retractedMemoryIds).toEqual(["forget-post-memory", "forget-reply-memory"]);
        expect(Array.sort(Array.flatten(yield* memorySyncBatches), Order.string)).toEqual([
          "forget-post-memory",
          "forget-reply-memory",
        ]);
        expect(yield* profileRefreshes).toEqual([WORKSPACE_REFRESH, WORKSPACE_REFRESH]);
        expect((yield* meilisearch.getComments).deleted).toEqual([adaReply.commentId]);
        expect(roster).toEqual({
          state: "present",
          displayName: "",
          avatarUrl: null,
          forgottenAt: expect.any(Date),
        });
        expect(peer.rosterCount).toBe(0);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does nothing more when the same request runs again", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedForgettable;
      yield* forgetAda;

      const deliveries = yield* db.connectDelivery.count({
        where: { sourcePeerId: DISCORD_PEER_ID },
      });
      const synced = yield* memorySyncBatches;
      const refreshed = yield* profileRefreshes;

      yield* forgetAda;

      expect(yield* db.connectDelivery.count({ where: { sourcePeerId: DISCORD_PEER_ID } })).toBe(
        deliveries,
      );
      expect(yield* memorySyncBatches).toEqual(synced);
      expect(yield* profileRefreshes).toEqual(refreshed);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "remembers to forget someone who never posted without seating them, and ignores a peer that is not a chat peer",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* setupDiscordConnection("launch");
        yield* forgetChatPerson({ peerId: DISCORD_PEER_ID, externalUserId: "4002" });
        yield* forgetChatPerson({ peerId: HOST_PEER_ID, externalUserId: "4003" });

        const rows = yield* db.connectChannelMember.findMany({
          select: { peerId: true, externalUserId: true, state: true, forgottenAt: true },
        });

        expect(rows).toEqual([
          {
            peerId: DISCORD_PEER_ID,
            externalUserId: "4002",
            state: "left",
            forgottenAt: expect.any(Date),
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
  );
});
