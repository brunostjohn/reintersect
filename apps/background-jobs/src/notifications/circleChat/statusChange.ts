import type { StatusChangeNotificationRequest } from "#notifications/circleChat/types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { syncAgreedNotifications } from "#notifications/circleChat/agreedSync";
import { loadChatNotificationCircle } from "#notifications/circleChat/circle";
import { isLoopChange } from "#notifications/circleChat/loopChangesContent";
import { advanceLoopDigest } from "#notifications/circleChat/loopWindow";
import { syncWaitingNotifications } from "#notifications/circleChat/waitingSync";

export const notifyConversationStatusChange = Effect.fn("circleChat.notifications.statusChange")(
  function* ({ teamId, postId, changeId }: StatusChangeNotificationRequest) {
    const db = yield* PrismaService;

    const change = yield* db.conversationStatusChange
      .findFirst({
        where: { id: changeId, teamId, postId },
        select: {
          id: true,
          postId: true,
          createdAt: true,
          fromPhase: true,
          toPhase: true,
          whyMessageId: true,
          evidenceMessageIds: true,
          card: { select: { agreedAt: true } },
        },
      })
      .pipe(
        Effect.map((row) =>
          Option.flatMap(Option.fromNullable(row), ({ card, ...filed }) =>
            Option.map(Option.fromNullable(card), (live) => ({ ...filed, postId, card: live })),
          ),
        ),
      );

    if (Option.isNone(change) || change.value.toPhase === "quiet") return;

    const circle = yield* loadChatNotificationCircle(teamId);

    if (Option.isNone(circle)) return;

    yield* syncWaitingNotifications({ teamId, change: change.value });
    yield* syncAgreedNotifications({ teamId, change: change.value });
    yield* advanceLoopDigest({ teamId, change: change.value }).pipe(
      Effect.when(() => isLoopChange(change.value)),
    );
  },
);
