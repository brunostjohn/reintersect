import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  filterPostReplyDigestEvents,
  filterPostSubReplyDigestEvents,
} from "#notifications/postDigestEvents";

describe("post digest events", () => {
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
