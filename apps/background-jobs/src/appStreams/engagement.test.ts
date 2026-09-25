import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import { MemoryScheduling } from "#memory/scheduling";
import { engageAppConversationOnAgentRead } from "./engagement";

const engage = (count: number) => {
  const updateMany = vi.fn(() => Effect.succeed({ count }));
  const schedulePostExtraction = vi.fn(() => Effect.void);
  const capture = vi.fn(() => Effect.void);
  const layer = Layer.mergeAll(
    Layer.succeed(CurrentUser, { memberId: "member-1", orgId: "org-1", userId: "user-1" }),
    Layer.succeed(PrismaService, { teamMessageBoardPost: { updateMany } } as never),
    Layer.succeed(MemoryScheduling, { schedulePostExtraction } as never),
    Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
  );
  const run = engageAppConversationOnAgentRead({
    conversationId: "conversation-1",
    streamId: "stream-1",
  }).pipe(Effect.provide(layer));

  return { capture, run, schedulePostExtraction, updateMany };
};

describe("engageAppConversationOnAgentRead", () => {
  it.effect("marks the conversation engaged, schedules extraction, and captures once", () => {
    const { capture, run, schedulePostExtraction, updateMany } = engage(1);

    return Effect.gen(function* () {
      yield* run;

      expect(updateMany).toHaveBeenCalledWith({
        where: {
          id: "conversation-1",
          appStreamId: { not: null },
          promotedAt: null,
          engagedAt: null,
        },
        data: { engagedAt: expect.any(Date) },
      });
      expect(schedulePostExtraction).toHaveBeenCalledWith({ postId: "conversation-1" });
      expect(capture).toHaveBeenCalledWith("app_conversation_engaged", {
        stream_id: "stream-1",
        conversation_id: "conversation-1",
        signal: "agent_read",
      });
    });
  });

  it.effect("does nothing further when the guarded write changed no row", () => {
    const { capture, run, schedulePostExtraction } = engage(0);

    return Effect.gen(function* () {
      yield* run;

      expect(schedulePostExtraction).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
    });
  });
});
