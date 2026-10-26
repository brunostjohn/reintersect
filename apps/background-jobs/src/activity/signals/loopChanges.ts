import type { ActivitySignalBuilderInput } from "#activity/notificationSignals";
import type { LoopChangeEntry, LoopDigestRange } from "#notifications/circleChat/types";
import type { Placement } from "./placement";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Match, Option } from "effect";
import { loadLoopChanges } from "#notifications/circleChat/loopChangesContent";
import { conversationNoticeSignals } from "./conversationKinds";

const placementOf = ({ phase }: LoopChangeEntry): Placement =>
  Match.value(phase).pipe(
    Match.when("decided", () => ({
      reason: "decided" as const,
      tier: "worthKnowing" as const,
      verb: "readDecision" as const,
      target: null,
    })),
    Match.orElse(() => ({
      reason: "followingCircle" as const,
      tier: "worthKnowing" as const,
      verb: null,
      target: null,
    })),
  );

export const loopChangesSignals = Effect.fn("activity.signals.loopChanges")(function* ({
  payload,
  memberIds,
}: ActivitySignalBuilderInput<LoopDigestRange>) {
  const db = yield* PrismaService;

  const entries = yield* loadLoopChanges(payload);
  const changes = yield* db.conversationStatusChange.findMany({
    where: { id: { in: Array.map(entries, ({ changeId }) => changeId) }, source: "person" },
    select: { id: true, actorMemberId: true },
  });
  const actors = HashMap.fromIterable(
    Array.map(changes, ({ id, actorMemberId }) => [id, actorMemberId] as const),
  );

  const signals = yield* Effect.forEach(entries, (entry) =>
    conversationNoticeSignals("conversation-loop-changes", {
      postId: entry.postId,
      memberIds,
      occurrenceKey: `status:${entry.changeId}`,
      actorId: Option.getOrNull(
        Option.flatMap(HashMap.get(actors, entry.changeId), Option.fromNullable),
      ),
      occurredAt: entry.changedAt,
      placement: placementOf(entry),
    }),
  );

  return Array.flatten(signals);
});
