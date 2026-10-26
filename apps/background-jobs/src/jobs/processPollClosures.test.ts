import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { Effect, Exit, Layer, Option } from "effect";
import { beforeEach, vi } from "vitest";
import { NO_ACTIVITY_PUSHES } from "#lib/notifications/activityPush";
import { ProcessPollClosures } from "./processPollClosures";

const delivery = vi.hoisted(() => ({ run: vi.fn(), send: vi.fn() }));
vi.mock("#notifications/pollClosed", () => ({ PollClosedNotification: { run: delivery.run } }));
vi.mock("#lib/notifications/util", () => ({ deliverCreatedNotifications: delivery.send }));

const run = ProcessPollClosures.run as (
  ...args: Parameters<typeof ProcessPollClosures.run>
) => Effect.Effect<void, unknown, PrismaService | AnalyticsService>;

const poll = {
  id: "poll-1",
  postId: "post-1",
  closedAt: new Date(0),
  closureVersion: 1,
  notifiedClosureVersion: 0,
  author: { id: "author", userId: "user", organizationId: "org" },
  votes: [{ memberId: "voter" }],
};

const fixture = ({
  currentPoll = poll,
  deadline = true,
  pendingIds = ["poll-1"],
}: {
  currentPoll?: typeof poll | null;
  deadline?: boolean;
  pendingIds?: readonly string[];
} = {}) => {
  const lock = vi.fn(() => Effect.succeed([]));
  const query = vi.fn((sql: string) =>
    sql.startsWith('SELECT "id" FROM "Poll"')
      ? Effect.succeed(pendingIds.map((id) => ({ id })))
      : lock(),
  );
  const findUnique = vi.fn(({ select }: { select?: unknown }) =>
    Effect.succeed(select ? { postId: "post-1" } : currentPoll),
  );
  const updateMany = vi.fn(() => Effect.succeed({ count: deadline ? 1 : 0 }));
  const update = vi.fn(() => Effect.succeed(poll));
  const capture = vi.fn(() => Effect.void);
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      $queryRawUnsafe: query,
      $transaction: (effect: Effect.Effect<unknown>) => effect,
      poll: { findUnique, updateMany, update, findFirst: () => Effect.succeed(currentPoll) },
    } as never),
    Layer.succeed(AnalyticsService, { capture } as never),
  );
  return { layer, query, updateMany, update, capture };
};

beforeEach(() => {
  delivery.run
    .mockReset()
    .mockReturnValue(Effect.succeed([{ id: "notification", memberId: "voter" }]));
  delivery.send.mockReset().mockReturnValue(Effect.void);
});

describe("poll closure worker", () => {
  it.effect(
    "keeps closing later polls when one poll in the batch fails, then fails the run",
    () => {
      const { layer } = fixture({ pendingIds: ["poll-1", "poll-2"] });
      delivery.run
        .mockReturnValueOnce(Effect.die("unrepresentable notification key"))
        .mockReturnValue(Effect.succeed([{ id: "notification", memberId: "voter" }]));
      return Effect.gen(function* () {
        const exit = yield* Effect.exit(run({}, Option.none()));
        expect(Exit.isFailure(exit)).toBe(true);
        expect(delivery.run).toHaveBeenCalledTimes(2);
        expect(delivery.send).toHaveBeenCalledOnce();
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect(
    "locks the conversation, persists closure notifications, then records and delivers the deadline outcome",
    () => {
      const { layer, query, updateMany, update, capture } = fixture();
      return Effect.gen(function* () {
        yield* run({}, Option.none());
        expect(query).toHaveBeenCalledWith(
          'SELECT "id" FROM "TeamMessageBoardPost" WHERE "id" = $1 FOR UPDATE',
          "post-1",
        );
        expect(updateMany).toHaveBeenCalledWith(
          expect.objectContaining({
            data: expect.objectContaining({
              closedByMemberId: null,
              closureVersion: { increment: 1 },
            }),
          }),
        );
        expect(delivery.run).toHaveBeenCalledWith(
          { pollId: "poll-1", closureVersion: 1 },
          { deferDelivery: true },
        );
        expect(update).toHaveBeenCalledWith({
          where: { id: "poll-1" },
          data: { notifiedClosureVersion: 1 },
        });
        expect(delivery.send).toHaveBeenCalledWith({
          notifications: [{ id: "notification", memberId: "voter" }],
          alertMemberIds: ["voter"],
          pushPolicy: NO_ACTIVITY_PUSHES,
        });
        expect(capture).toHaveBeenCalledWith(
          expect.objectContaining({
            event: "poll_closed",
            properties: {
              poll_id: "poll-1",
              conversation_id: "post-1",
              reason: "deadline",
              respondent_count: 1,
              closure_version: 1,
              $insert_id: "poll_closed:poll-1:1",
            },
          }),
        );
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("does not recreate an already-notified closure", () => {
    const { layer, update, capture } = fixture({
      currentPoll: { ...poll, notifiedClosureVersion: 1 },
      deadline: false,
    });
    return Effect.gen(function* () {
      yield* run({ pollId: "poll-1" }, Option.none());
      expect(delivery.run).not.toHaveBeenCalled();
      expect(delivery.send).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("ignores work for deleted polls", () => {
    const { layer, update } = fixture({ currentPoll: null, deadline: false });
    return Effect.gen(function* () {
      yield* run({}, Option.none());
      expect(delivery.run).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("leaves failed notification persistence retryable", () => {
    const { layer, update } = fixture();
    delivery.run.mockReturnValue(Effect.fail("notification write unavailable"));
    return Effect.gen(function* () {
      const exit = yield* Effect.exit(run({}, Option.none()));
      expect(Exit.isFailure(exit)).toBe(true);
      expect(update).not.toHaveBeenCalled();
      expect(delivery.send).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("delivers the committed closure notification before analytics can fail", () => {
    const { layer, capture } = fixture();
    capture.mockReturnValue(Effect.die("analytics unavailable"));
    return Effect.gen(function* () {
      const exit = yield* Effect.exit(run({}, Option.none()));
      expect(Exit.isFailure(exit)).toBe(true);
      expect(delivery.send).toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
