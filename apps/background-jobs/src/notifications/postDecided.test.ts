import type { RedisClientService, S3Service, WebPush } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { NotificationKeys } from "@reintersect/effect/schema";
import {
  AnalyticsTestLayer,
  observeRedisPublications,
  RedisTestLayer,
  S3TestLayer,
  WebPushTestLayer,
} from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { PostDecidedNotification } from "#notifications/postDecided";

vi.mock("#activity/signals/conversationKinds", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const POST_ID = "post-1";
const DECISION_ID = "decision-1";
const RESOLVER_ID = "member-1";

interface RunnablePostDecidedNotification {
  run: (
    payload: { postId: string; decisionId: string },
    context: { actorId?: string },
  ) => Effect.Effect<void, unknown, PrismaService | RedisClientService | S3Service | WebPush>;
}

const notification = PostDecidedNotification as unknown as RunnablePostDecidedNotification;

const notificationTestLayer = (prismaLayer: Layer.Layer<PrismaService>) =>
  Layer.mergeAll(AnalyticsTestLayer, prismaLayer, RedisTestLayer, S3TestLayer, WebPushTestLayer);

describe("PostDecidedNotification", () => {
  it.effect("leaves a chat circle's decision to the loop digest", () => {
    const findMany = vi.fn(() => Effect.succeed([{ teamMember: { memberId: "recipient-1" } }]));
    const createManyAndReturn = vi.fn();
    const prismaLayer = Layer.succeed(PrismaService, {
      conversationCard: { findUnique: () => Effect.succeed({ teamId: "team-1" }) },
      team: {
        findUnique: () =>
          Effect.succeed({
            id: "team-1",
            orgId: "org-1",
            kind: "chat",
            slug: "customer-support",
            name: "Customer Support",
            emoji: "🤵🏽‍♀️",
            connectPeer: null,
          }),
      },
      teamMessageBoardPostSubscriber: { findMany },
      notification: { createManyAndReturn },
    } as never);

    return Effect.gen(function* () {
      yield* notification.run(
        { postId: POST_ID, decisionId: DECISION_ID },
        { actorId: RESOLVER_ID },
      );

      expect(findMany).not.toHaveBeenCalled();
      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(
      Effect.locally(MemoryFeatureGateOverride, true),
      Effect.provide(notificationTestLayer(prismaLayer)),
    );
  });

  it.effect("uses the resolver's first name and profile image", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prismaLayer = Layer.succeed(PrismaService, {
      conversationCard: { findUnique: () => Effect.succeed(null) },
      teamMessageBoardPostSubscriber: {
        findMany: () => Effect.succeed([{ teamMember: { memberId: "recipient-1" } }]),
      },
      teamMessageBoardPostDecision: {
        findFirst: () =>
          Effect.succeed({
            titleText: "Weight customer feedback by real-world impact",
            resolvedBy: {
              user: {
                firstName: "Austin",
                image: "avatars/austin.png",
                imageTransformedAt: null,
              },
            },
            post: {
              currentDecisionId: DECISION_ID,
              decisions: [],
              team: {
                id: "team-1",
                name: "Customer Support",
                emoji: "🤵🏽‍♀️",
                slug: "customer-support",
              },
            },
          }),
      },
      member: { findMany: () => Effect.succeed([]) },
      notification: { createManyAndReturn },
    } as never);

    return Effect.gen(function* () {
      yield* notification.run(
        { postId: POST_ID, decisionId: DECISION_ID },
        { actorId: RESOLVER_ID },
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            subject: "Austin resolved a conversation in 🤵🏽‍♀️Customer Support.",
            body: "Weight customer feedback by real-world impact",
            avatar: "https://apollo.cdn.reintersect.com/avatars/austin.png",
            deleteKeys: [
              NotificationKeys.team("team-1"),
              NotificationKeys.post(POST_ID),
              NotificationKeys.decision(DECISION_ID),
            ],
          }),
        ],
      });
    }).pipe(Effect.provide(notificationTestLayer(prismaLayer)));
  });

  it.effect("describes a replacement decision as an update", () => {
    const createManyAndReturn = vi.fn(() => Effect.succeed([]));
    const prismaLayer = Layer.succeed(PrismaService, {
      conversationCard: { findUnique: () => Effect.succeed(null) },
      teamMessageBoardPostSubscriber: {
        findMany: () => Effect.succeed([{ teamMember: { memberId: "recipient-1" } }]),
      },
      teamMessageBoardPostDecision: {
        findFirst: () =>
          Effect.succeed({
            titleText: "Prioritize customer impact over request volume",
            resolvedBy: {
              user: {
                firstName: "Austin",
                image: "avatars/austin.png",
                imageTransformedAt: new Date("2026-09-24T12:00:00.000Z"),
              },
            },
            post: {
              currentDecisionId: DECISION_ID,
              decisions: [{ id: "decision-older" }],
              team: {
                id: "team-1",
                name: "Customer Support",
                emoji: "🤵🏽‍♀️",
                slug: "customer-support",
              },
            },
          }),
      },
      member: { findMany: () => Effect.succeed([]) },
      notification: { createManyAndReturn },
    } as never);

    return Effect.gen(function* () {
      yield* notification.run(
        { postId: POST_ID, decisionId: DECISION_ID },
        { actorId: RESOLVER_ID },
      );

      expect(createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            subject: "Austin updated the decision in 🤵🏽‍♀️Customer Support.",
            body: "Prioritize customer impact over request volume",
            avatar: "https://apollo.cdn.reintersect.com/avatars/austin.png__v/w128.webp",
          }),
        ],
      });
    }).pipe(Effect.provide(notificationTestLayer(prismaLayer)));
  });

  it.effect("does not fan out when the decision belongs to another post", () => {
    const findFirst = vi.fn(() => Effect.succeed(null));
    const createManyAndReturn = vi.fn();
    const prismaLayer = Layer.succeed(PrismaService, {
      conversationCard: { findUnique: () => Effect.succeed(null) },
      teamMessageBoardPostSubscriber: {
        findMany: () => Effect.succeed([{ teamMember: { memberId: RESOLVER_ID } }]),
      },
      teamMessageBoardPostDecision: { findFirst },
      notification: { createManyAndReturn },
    } as never);

    return Effect.gen(function* () {
      const { publications } = yield* observeRedisPublications({
        operation: notification.run(
          { postId: POST_ID, decisionId: DECISION_ID },
          { actorId: RESOLVER_ID },
        ),
      });

      expect(findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: DECISION_ID, postId: POST_ID } }),
      );
      expect(createManyAndReturn).not.toHaveBeenCalled();
      expect(publications).toStrictEqual([]);
    }).pipe(Effect.provide(notificationTestLayer(prismaLayer)));
  });

  it.effect("does not persist after the decision is removed", () => {
    const createManyAndReturn = vi.fn();
    const prismaLayer = Layer.succeed(PrismaService, {
      conversationCard: { findUnique: () => Effect.succeed(null) },
      teamMessageBoardPostSubscriber: {
        findMany: () => Effect.succeed([{ teamMember: { memberId: "recipient-1" } }]),
      },
      teamMessageBoardPostDecision: {
        findFirst: () =>
          Effect.succeed({
            titleText: "Weight customer feedback by real-world impact",
            resolvedBy: null,
            post: {
              currentDecisionId: null,
              decisions: [],
              team: {
                id: "team-1",
                name: "Customer Support",
                emoji: "🤵🏽‍♀️",
                slug: "customer-support",
              },
            },
          }),
      },
      notification: { createManyAndReturn },
    } as never);

    return Effect.gen(function* () {
      const { publications } = yield* observeRedisPublications({
        operation: notification.run(
          { postId: POST_ID, decisionId: DECISION_ID },
          { actorId: RESOLVER_ID },
        ),
      });

      expect(createManyAndReturn).not.toHaveBeenCalled();
      expect(publications).toStrictEqual([]);
    }).pipe(Effect.provide(notificationTestLayer(prismaLayer)));
  });
});
