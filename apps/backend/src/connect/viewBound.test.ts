import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { BRUNO_MEMBER_ID, FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { Array, DateTime, Effect, Exit, Layer } from "effect";
import { createServerTestLayer, seedDecision } from "#__test__/index";
import { seedReintersectPeer } from "./testFixtures";
import { loadViewConversation } from "./view";
import { seedViewCall } from "./viewCallFixtures";
import { loadViewCircle } from "./viewCircle";
import { loadViewConversations } from "./viewIndex";
import { loadViewReplies } from "./viewReplies";
import {
  minutesAfterBase,
  seedConnection,
  seedCrossableDecision,
  seedPost,
  seedReply,
} from "./viewTestFixtures";
import { conversationNotFound } from "./viewVisibility";
import { ViewWindowRequest } from "./viewWindow";

const TestLayer = Layer.mergeAll(
  createServerTestLayer({ seed: true }),
  RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
);

const HEAD = ViewWindowRequest.Head();

const AFTER_THE_END = "Written after the channel left";

describe("connect viewer after the Slack channel leaves", () => {
  it.effect("freezes at the disconnect even while a Reintersect peer stays connected", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { teamId, connectionId, key, slackPeerId } = yield* seedConnection;

      yield* seedReintersectPeer(connectionId);

      const shared = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Launch plan",
        createdAt: minutesAfterBase(0),
      });
      const before = yield* seedReply({
        postId: shared.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Before the end",
      });
      const earlyCall = yield* seedViewCall({
        teamId,
        postId: shared.id,
        status: "ended",
        createdAt: minutesAfterBase(1),
      });

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "disconnected", disconnectedAt: minutesAfterBase(2) },
      });

      const later = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: AFTER_THE_END,
        createdAt: minutesAfterBase(3),
      });
      const lateCall = yield* seedViewCall({
        teamId,
        postId: shared.id,
        status: "scheduled",
        createdAt: minutesAfterBase(4),
      });

      yield* seedReply({
        postId: shared.id,
        authorId: BRUNO_MEMBER_ID,
        createdAt: minutesAfterBase(4),
        text: AFTER_THE_END,
      });
      yield* seedCrossableDecision({
        postId: shared.id,
        titleText: AFTER_THE_END,
        createdAt: minutesAfterBase(5),
      });

      const circle = yield* loadViewCircle({ connectionId, key });
      const index = yield* loadViewConversations({ connectionId, key, request: HEAD, limit: 10 });
      const conversation = yield* loadViewConversation({ connectionId, key, postId: shared.id });
      const replies = yield* loadViewReplies({
        connectionId,
        key,
        postId: shared.id,
        request: HEAD,
        limit: 10,
      });
      const hidden = yield* Effect.exit(
        loadViewConversation({ connectionId, key, postId: later.id }),
      );

      expect(circle).toMatchObject({ status: "disconnected", conversationCount: 1 });
      expect(circle.endedAt).toStrictEqual(DateTime.unsafeMake(minutesAfterBase(2)));
      expect(Array.map(index.items, ({ id }) => id)).toStrictEqual([shared.id]);
      expect(index.items[0]?.lastActivityAt).toStrictEqual(
        DateTime.unsafeMake(minutesAfterBase(1)),
      );
      expect(conversation).toMatchObject({ replyCount: 1, decision: null });
      expect(conversation.callIds).toStrictEqual([earlyCall.id]);
      expect(Array.map(replies.items, ({ id }) => id)).toStrictEqual([before.id]);
      expect(hidden).toStrictEqual(Exit.fail(conversationNotFound()));
      expect(JSON.stringify([circle, index, conversation, replies])).not.toContain(AFTER_THE_END);
      expect(JSON.stringify(conversation)).not.toContain(lateCall.id);
    }).pipe(Effect.provide(TestLayer)),
  );

  it.effect("shows only decisions composed under the firewall", () =>
    Effect.gen(function* () {
      const { teamId, connectionId, key } = yield* seedConnection;

      const firewalled = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Pricing",
        createdAt: minutesAfterBase(0),
      });
      const open = yield* seedPost({
        teamId,
        authorId: FABIA_MEMBER_ID,
        title: "Hiring",
        createdAt: minutesAfterBase(1),
      });
      const crossableId = yield* seedCrossableDecision({
        postId: firewalled.id,
        titleText: "Ship on Friday",
      });
      const openId = yield* seedDecision({
        postId: open.id,
        titleText: "Built from workspace memory",
      });

      const circle = yield* loadViewCircle({ connectionId, key });
      const index = yield* loadViewConversations({ connectionId, key, request: HEAD, limit: 10 });
      const shown = yield* loadViewConversation({ connectionId, key, postId: firewalled.id });
      const withheld = yield* loadViewConversation({ connectionId, key, postId: open.id });

      expect(circle.decisionCount).toBe(1);
      expect(shown.decision).toMatchObject({ id: crossableId, title: "Ship on Friday" });
      expect(Object.keys(shown.resources.decisions)).toStrictEqual([crossableId]);
      expect(withheld.decision).toBeNull();
      expect(withheld.resources.decisions).toStrictEqual({});
      expect(JSON.stringify([index, withheld])).not.toContain("Built from workspace memory");
      expect(JSON.stringify(withheld)).not.toContain(openId);
    }).pipe(Effect.provide(TestLayer)),
  );
});
