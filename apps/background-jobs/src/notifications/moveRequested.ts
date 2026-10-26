import { m } from "@reintersect/copy/messages";
import { Effect, Option, Schema } from "effect";
import { moveRequestedSignals } from "#activity/signals/dmExtras";
import { createNotification } from "#lib/notifications/index";
import { MoveRequestActivitySource } from "#notifications/activitySources";
import { isRecipientViewingConversation } from "#notifications/newDirectMessage";

export const MOVE_REQUESTED_NOTIFICATION = "move-requested";

const MOVE_TAGS = ["messages", "move"];

const loadPendingMove = Effect.fn("MoveRequestedNotification.loadPendingMove")(function* (
  moveRequestId: string,
) {
  const source = yield* Effect.serviceOption(MoveRequestActivitySource);

  const request = yield* Option.match(source, {
    onNone: () => Effect.succeedNone,
    onSome: ({ load }) => load(moveRequestId),
  });

  return Option.filter(request, ({ status }) => status === "pending");
});

export const MoveRequestedNotification = createNotification({
  id: MOVE_REQUESTED_NOTIFICATION,
  activity: moveRequestedSignals,
  payload: Schema.Struct({ moveRequestId: Schema.String }),
  membersToNotify: Effect.fn("MoveRequestedNotification.membersToNotify")(function* ({
    moveRequestId,
  }) {
    const request = yield* loadPendingMove(moveRequestId);

    return Option.match(request, {
      onNone: () => [],
      onSome: ({ approverMemberId }) => [approverMemberId],
    });
  }),
  filterAlertRecipients: Effect.fn("MoveRequestedNotification.filterAlertRecipients")(function* (
    memberIds,
    { moveRequestId },
  ) {
    const request = yield* loadPendingMove(moveRequestId);
    if (Option.isNone(request)) return [];

    const { approverMemberId, requesterMemberId } = request.value;
    const viewing = yield* isRecipientViewingConversation(requesterMemberId, approverMemberId).pipe(
      Effect.catchTag("RedisError", (cause) =>
        Effect.logWarning("Failed to check direct-message viewing presence", {
          cause,
          recipientId: approverMemberId,
        }).pipe(Effect.as(false)),
      ),
    );

    return viewing ? memberIds.filter((memberId) => memberId !== approverMemberId) : memberIds;
  }),
  create: Effect.fn("MoveRequestedNotification.create")(function* ({ moveRequestId }) {
    const request = yield* loadPendingMove(moveRequestId);
    if (Option.isNone(request)) return undefined;

    const { requesterMemberId, requesterFirstName, circleName, redirectUrl } = request.value;

    return {
      tags: MOVE_TAGS,
      deleteKeys: [],
      readKeys: [],
      subject: m.activity_notify_move_subject({ name: requesterFirstName, circle: circleName }),
      body: m.activity_notify_move_body(),
      redirectUrl,
      data: {
        moveRequestId,
        workflow: MOVE_REQUESTED_NOTIFICATION,
        tags: MOVE_TAGS,
        actor: { id: requesterMemberId, firstName: requesterFirstName },
      },
    };
  }),
});
