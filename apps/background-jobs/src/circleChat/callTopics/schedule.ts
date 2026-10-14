import type { CallTopicsPayload } from "#circleChat/callTopics/schema";
import { PrismaService } from "@reintersect/database";
import { logAndIgnoreFailure } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { CircleChatScheduling } from "#circleChat/scheduling";

export const scheduleCallTopics = Effect.fn("circleChat.callTopics.schedule")(
  function* (payload: CallTopicsPayload) {
    const db = yield* PrismaService;
    const scheduling = yield* Effect.serviceOption(CircleChatScheduling);

    const team = yield* db.team.findUnique({
      where: { id: payload.teamId },
      select: { kind: true },
    });

    if (team?.kind !== "chat") return;

    yield* Effect.transposeMapOption(scheduling, ({ callTopics }) => callTopics(payload));
  },
  logAndIgnoreFailure({ label: "Couldn't schedule the call topics for circle chat" }),
);
