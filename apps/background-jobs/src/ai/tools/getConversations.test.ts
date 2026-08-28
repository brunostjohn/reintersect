import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { GetConversationsLive } from "./getConversations";

const SUBJECT = {
  memberId: "member-1",
  orgId: "org-1",
  userId: "user-1",
};

describe("GetConversations", () => {
  it.effect("opens the first page with an omitted or null cursor", () => {
    const findCursor = vi.fn(() => Effect.succeed({ id: "unused" }));
    const findConversations = vi.fn((_query: { cursor?: { id: string }; skip: number }) =>
      Effect.succeed([]),
    );
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findFirst: findCursor,
          findMany: findConversations,
        },
      } as never),
    );

    return Effect.gen(function* () {
      yield* GetConversationsLive({});
      yield* GetConversationsLive({ cursor: null });

      expect(findCursor).not.toHaveBeenCalled();
      expect(findConversations).toHaveBeenCalledTimes(2);

      for (const [query] of findConversations.mock.calls) {
        expect(query).toMatchObject({ cursor: undefined, skip: 0 });
      }
    }).pipe(Effect.provide(layer));
  });

  it.effect("rejects a cursor outside the authorized circle selection", () => {
    const findCursor = vi.fn(() => Effect.succeed(null));
    const findConversations = vi.fn(() => Effect.succeed([]));
    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, SUBJECT),
      Layer.succeed(PrismaService, {
        teamMessageBoardPost: {
          findFirst: findCursor,
          findMany: findConversations,
        },
      } as never),
    );

    return Effect.gen(function* () {
      const exit = yield* GetConversationsLive({
        circleIds: ["circle-1"],
        cursor: "conversation-in-another-circle",
      }).pipe(Effect.exit);

      expect(exit).toMatchObject({
        _tag: "Failure",
        cause: {
          _tag: "Fail",
          error: {
            _tag: "InvalidGetConversationsCursorError",
            cursor: "conversation-in-another-circle",
          },
        },
      });
      expect(findCursor).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            id: "conversation-in-another-circle",
            team: expect.objectContaining({ id: { in: ["circle-1"] } }),
          }),
        }),
      );
      expect(findConversations).not.toHaveBeenCalled();
    }).pipe(Effect.provide(layer));
  });
});
