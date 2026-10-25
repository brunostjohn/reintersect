import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { filterPostActivityDigestEvents } from "#notifications/postDigestEvents";

describe("post digest events", () => {
  it.effect("keeps post activity across threads while removing only a muted thread", () => {
    const findReplies = vi.fn(() =>
      Effect.succeed([
        {
          event: { id: "activity-2" },
          repliesToId: null,
        },
        {
          event: { id: "activity-3" },
          repliesToId: "reply-2",
        },
        {
          event: { id: "activity-4" },
          repliesToId: "reply-1",
        },
      ]),
    );
    const findMutedThreads = vi.fn(() => Effect.succeed([{ commentId: "reply-2" }]));
    const layer = Layer.succeed(PrismaService, {
      teamMember: { findFirst: () => Effect.succeed({ id: "team-member-1" }) },
      teamMessageBoardPostComment: { findMany: findReplies },
      teamMessageBoardPostSubscriber: {
        findFirst: () =>
          Effect.succeed({
            lastSeenActivityId: "activity-1",
            notificationPreference: "following",
          }),
      },
      teamMessageBoardPostCommentThreadSubscriber: { findMany: findMutedThreads },
    } as never);

    return Effect.gen(function* () {
      const eventIds = yield* filterPostActivityDigestEvents({
        eventIds: ["activity-4", "activity-3", "activity-2"],
        memberId: "member-1",
        postId: "post-1",
      });

      expect(eventIds).toEqual(["activity-2", "activity-4"]);
      expect(findReplies).toHaveBeenCalledWith({
        where: {
          uploadStaged: false,
          authorId: { not: "member-1" },
          postId: "post-1",
          event: { id: { in: ["activity-4", "activity-3", "activity-2"] } },
        },
        select: {
          event: { select: { id: true } },
          repliesToId: true,
        },
        orderBy: { event: { id: "asc" } },
      });
      expect(findMutedThreads).toHaveBeenCalledWith({
        where: {
          commentId: { in: ["reply-2", "reply-1"] },
          teamMemberId: "team-member-1",
          notificationsMuted: true,
        },
        select: { commentId: true },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("drops post activity at or before the event ULID watermark", () => {
    const layer = Layer.succeed(PrismaService, {
      teamMember: { findFirst: () => Effect.succeed({ id: "team-member-1" }) },
      teamMessageBoardPostComment: {
        findMany: () =>
          Effect.succeed([
            {
              event: { id: "activity-1" },
              repliesToId: null,
            },
            {
              event: { id: "activity-2" },
              repliesToId: null,
            },
            {
              event: { id: "activity-3" },
              repliesToId: null,
            },
          ]),
      },
      teamMessageBoardPostSubscriber: {
        findFirst: () =>
          Effect.succeed({
            lastSeenActivityId: "activity-2",
            notificationPreference: "following",
          }),
      },
      teamMessageBoardPostCommentThreadSubscriber: { findMany: () => Effect.succeed([]) },
    } as never);

    return Effect.gen(function* () {
      expect(
        yield* filterPostActivityDigestEvents({
          eventIds: ["activity-1", "activity-2", "activity-3"],
          memberId: "member-1",
          postId: "post-1",
        }),
      ).toEqual(["activity-3"]);
    }).pipe(Effect.provide(layer));
  });
});
