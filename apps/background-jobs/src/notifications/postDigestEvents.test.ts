import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  filterPostActivityDigestEvents,
  filterPostReplyDigestEvents,
  filterPostSubReplyDigestEvents,
} from "#notifications/postDigestEvents";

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
            receiveNotifications: true,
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
          OR: [
            { notificationsMuted: true },
            { notificationsMuted: null, receiveNotifications: false },
          ],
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
            receiveNotifications: true,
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

  it.effect(
    "keeps surviving top-level events after the post watermark in chronological order",
    () => {
      const lastSeenReplyTime = new Date("2026-08-10T12:00:00.000Z");
      const findMany = vi.fn(() =>
        Effect.succeed([{ id: "unread-oldest" }, { id: "unread-newest" }]),
      );
      const layer = Layer.succeed(PrismaService, {
        teamMessageBoardPostSubscriber: {
          findFirst: () => Effect.succeed({ lastSeenReplyTime }),
        },
        teamMessageBoardPostComment: { findMany },
      } as never);

      return Effect.gen(function* () {
        const eventIds = yield* filterPostReplyDigestEvents({
          eventIds: ["unread-newest", "deleted", "seen", "unread-oldest"],
          memberId: "member-1",
        });

        expect(eventIds).toEqual(["unread-oldest", "unread-newest"]);
        expect(findMany).toHaveBeenCalledWith({
          where: {
            id: { in: ["unread-newest", "deleted", "seen", "unread-oldest"] },
            repliesToId: null,
            createdAt: { gt: lastSeenReplyTime },
          },
          select: { id: true },
          orderBy: { createdAt: "asc" },
        });
      }).pipe(Effect.provide(layer));
    },
  );

  it.effect("drops every event when the recipient is no longer subscribed", () => {
    const findMany = vi.fn(() => Effect.succeed([{ id: "event-1" }]));
    const layer = Layer.succeed(PrismaService, {
      teamMessageBoardPostSubscriber: {
        findFirst: () => Effect.succeed(null),
      },
      teamMessageBoardPostComment: { findMany },
    } as never);

    return Effect.gen(function* () {
      const eventIds = yield* filterPostReplyDigestEvents({
        eventIds: ["event-1"],
        memberId: "member-1",
      });

      expect(eventIds).toEqual([]);
      expect(findMany).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });

  it.effect("applies the subscribed thread watermark only to that thread", () => {
    const lastSeenSubreplyTime = new Date("2026-08-10T12:00:00.000Z");
    const findMany = vi.fn(() => Effect.succeed([{ id: "unread-subreply" }]));
    const findFirst = vi.fn(() => Effect.succeed({ lastSeenSubreplyTime }));
    const layer = Layer.succeed(PrismaService, {
      teamMessageBoardPostCommentThreadSubscriber: { findFirst },
      teamMessageBoardPostComment: { findMany },
    } as never);

    return Effect.gen(function* () {
      const eventIds = yield* filterPostSubReplyDigestEvents({
        eventIds: ["seen-subreply", "unread-subreply"],
        memberId: "member-1",
        repliesToId: "root-reply",
      });

      expect(eventIds).toEqual(["unread-subreply"]);
      expect(findFirst).toHaveBeenCalledOnce();
      expect(findMany).toHaveBeenCalledWith({
        where: {
          id: { in: ["seen-subreply", "unread-subreply"] },
          repliesToId: "root-reply",
          createdAt: { gt: lastSeenSubreplyTime },
        },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      });
    }).pipe(Effect.provide(layer));
  });
});
