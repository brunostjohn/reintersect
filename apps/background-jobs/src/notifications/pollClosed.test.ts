import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer, WebPushTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { PollClosedNotification } from "./pollClosed";

vi.mock("#activity/signals/conversationKinds", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const poll = {
  id: "poll-1",
  postId: "post-1",
  commentId: "reply-1",
  comment: { repliesToId: "root-reply" },
  createdByMemberId: "author",
  closedByMemberId: "author",
  question: "Which day?",
  post: { teamId: "team-1", team: { id: "team-1", slug: "team" } },
  votes: [{ memberId: "author" }, { memberId: "voter" }, { memberId: "voter" }],
};

const fixture = (currentPoll: typeof poll | null = poll) => {
  const findPoll = vi.fn(() => Effect.succeed(currentPoll));
  const findMembers = vi.fn(() => Effect.succeed([{ memberId: "voter" }]));
  const createManyAndReturn = vi.fn(() => Effect.succeed([]));
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      poll: { findFirst: findPoll },
      teamMember: { findMany: findMembers },
      notification: { createManyAndReturn },
    } as never),
    Layer.succeed(RedisClientService, {} as never),
    AnalyticsTestLayer,
    WebPushTestLayer,
  );
  return { layer, findPoll, findMembers, createManyAndReturn };
};

describe("poll closure notifications", () => {
  it.effect(
    "checks active, unmuted circle access and post/thread mutes for the author and current voters",
    () => {
      const { layer, findPoll, findMembers } = fixture();
      return Effect.gen(function* () {
        expect(
          yield* PollClosedNotification.membersToNotify(
            { pollId: "poll-1", closureVersion: 2 },
            {},
          ),
        ).toEqual(["voter"]);
        expect(findPoll).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: "poll-1", closureVersion: 2, closedAt: { not: null } },
          }),
        );
        expect(findMembers).toHaveBeenCalledWith({
          where: {
            AND: [
              expect.objectContaining({
                disabled: false,
                member: expect.objectContaining({ deactivated: false }),
              }),
              expect.objectContaining({
                teamId: "team-1",
                memberId: { in: ["author", "voter"], not: "author" },
                NOT: {
                  OR: [
                    {
                      postSubscriptions: {
                        some: { postId: "post-1", notificationPreference: "muted" },
                      },
                    },
                    {
                      teamMessageBoardPostCommentThreadSubscribers: {
                        some: { commentId: "root-reply", notificationsMuted: true },
                      },
                    },
                  ],
                },
              }),
            ],
          },
          select: { memberId: true },
        });
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("uses parent cleanup keys and links to the exact poll within its reply", () => {
    const { layer, createManyAndReturn } = fixture();
    return Effect.gen(function* () {
      yield* PollClosedNotification.run(
        { pollId: "poll-1", closureVersion: 2 },
        { deferDelivery: true },
      );
      expect(createManyAndReturn).toHaveBeenCalledWith({
        skipDuplicates: true,
        data: [
          expect.objectContaining({
            subject: "Poll closed",
            body: "Which day?",
            memberId: "voter",
            notificationType: "poll-closed",
            deleteKeys: ["team::team-1", "post::post-1", "poll::poll-1", "reply::reply-1"],
            readKeys: ["post::post-1"],
            redirectUrl: expect.stringContaining("?poll=poll-1#"),
          }),
        ],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("does not announce a reopened, deleted or superseded closure", () => {
    const { layer, createManyAndReturn, findMembers } = fixture(null);
    return Effect.gen(function* () {
      yield* PollClosedNotification.run(
        { pollId: "poll-1", closureVersion: 1 },
        { deferDelivery: true },
      );
      expect(findMembers).not.toHaveBeenCalled();
      expect(createManyAndReturn).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
