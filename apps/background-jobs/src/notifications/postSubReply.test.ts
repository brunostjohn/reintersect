import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { PostSubReplyNotification } from "#notifications/postSubReply";
import {
  NotificationRelevanceScheduling,
  type ScheduleNotificationRelevanceOptions,
} from "#notifications/relevance";

const extras = vi.hoisted(() => ({ enabled: true }));

vi.mock("#lib/notifications/index", () => ({
  createNotification: (options: unknown) => options,
}));

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectModule.void,
    memoryExtrasEnabled: () => EffectModule.succeed(extras.enabled),
    memoryExtrasOn: () => EffectModule.succeed(extras.enabled),
  };
});

const replies = [
  { id: "reply-1", postId: "post-1" },
  { id: "reply-2", postId: "post-1" },
  { id: "reply-elsewhere", postId: "post-2" },
];

const PrismaTestLayer = Layer.succeed(PrismaService, {
  teamMessageBoardPost: { findUnique: () => Effect.succeed({ team: { orgId: "org-1" } }) },
  teamMessageBoardPostComment: {
    findMany: ({ where }: { where: { id: { in: ReadonlyArray<string> } } }) =>
      Effect.succeed(replies.filter(({ id }) => where.id.in.includes(id))),
  },
} as never);

const makeRelevanceScheduling = () => {
  const scheduled: Array<ScheduleNotificationRelevanceOptions> = [];

  return {
    scheduled,
    layer: Layer.succeed(NotificationRelevanceScheduling, {
      schedule: (options: ScheduleNotificationRelevanceOptions) =>
        Effect.sync(() => {
          scheduled.push(options);
        }),
    }),
  };
};

interface ReplyDefinitionForTest {
  afterCreate: (
    rows: ReadonlyArray<{ id: string; memberId: string }>,
    payload: { excludedMemberIds: ReadonlyArray<string>; repliesToId: string; replyId: string },
    eventIds: ReadonlyArray<string>,
  ) => Effect.Effect<void>;
}

const definition = PostSubReplyNotification as unknown as ReplyDefinitionForTest;

const payload = { excludedMemberIds: [], repliesToId: "reply-root", replyId: "reply-1" };

describe("PostSubReplyNotification relevance", () => {
  it.effect("scores every reply the digest window covers", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* definition.afterCreate(
        [
          { id: "notification-1", memberId: "member-1" },
          { id: "notification-2", memberId: "member-2" },
        ],
        payload,
        ["reply-1", "reply-2"],
      );

      expect(relevance.scheduled).toStrictEqual([
        {
          notificationIds: ["notification-1", "notification-2"],
          postId: "post-1",
          replyIds: ["reply-1", "reply-2"],
        },
      ]);
    }).pipe(Effect.provide(Layer.merge(PrismaTestLayer, relevance.layer)));
  });

  it.effect("schedules no scoring while the memory extras are off", () => {
    extras.enabled = false;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* definition.afterCreate([{ id: "notification-1", memberId: "member-1" }], payload, [
        "reply-1",
      ]);

      expect(relevance.scheduled).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(PrismaTestLayer, relevance.layer)));
  });
});
