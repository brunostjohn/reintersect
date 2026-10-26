import type { FollowUpActivity } from "#notifications/types";
import { m } from "@reintersect/copy/messages";
import { Effect, Match, Option, Schema } from "effect";
import { followUpDueSignals } from "#activity/signals/dmExtras";
import { createNotification } from "#lib/notifications/index";
import { FollowUpActivitySource } from "#notifications/activitySources";

export const FOLLOW_UP_DUE_NOTIFICATION = "follow-up-due";

const FOLLOW_UP_TAGS = ["messages", "follow-up"];

const loadPendingFollowUp = Effect.fn("FollowUpDueNotification.loadPending")(function* (
  followUpId: string,
) {
  const source = yield* Effect.serviceOption(FollowUpActivitySource);

  const followUp = yield* Option.match(source, {
    onNone: () => Effect.succeedNone,
    onSome: ({ load }) => load(followUpId),
  });

  return Option.filter(followUp, ({ status }) => status === "pending");
});

const followUpSubject = ({ kind, subject }: FollowUpActivity) =>
  Match.value(kind).pipe(
    Match.when("remindMe", () => m.activity_notify_follow_up_remind_subject()),
    Match.when("noReplyBy", () =>
      Match.value(subject).pipe(
        Match.when({ kind: "dm" }, ({ partnerFirstName }) =>
          partnerFirstName === null
            ? m.activity_notify_follow_up_no_reply_subject_unattributed()
            : m.activity_notify_follow_up_no_reply_subject({ name: partnerFirstName }),
        ),
        Match.orElse(() => m.activity_notify_follow_up_no_reply_subject_unattributed()),
      ),
    ),
    Match.exhaustive,
  );

const followUpData = ({ kind, subject }: FollowUpActivity) =>
  Match.value(subject).pipe(
    Match.when({ kind: "dm" }, ({ partnerMemberId, messageId }) => ({
      followUpKind: kind,
      partnerMemberId,
      messageId,
    })),
    Match.when({ kind: "chat" }, ({ circleId, postId, messageId }) => ({
      followUpKind: kind,
      circleId,
      postId,
      messageId,
    })),
    Match.exhaustive,
  );

export const FollowUpDueNotification = createNotification({
  id: FOLLOW_UP_DUE_NOTIFICATION,
  activity: followUpDueSignals,
  payload: Schema.Struct({ followUpId: Schema.String }),
  membersToNotify: Effect.fn("FollowUpDueNotification.membersToNotify")(function* ({ followUpId }) {
    const followUp = yield* loadPendingFollowUp(followUpId);

    return Option.match(followUp, {
      onNone: () => [],
      onSome: ({ ownerMemberId }) => [ownerMemberId],
    });
  }),
  create: Effect.fn("FollowUpDueNotification.create")(function* ({ followUpId }) {
    const followUp = yield* loadPendingFollowUp(followUpId);
    if (Option.isNone(followUp)) return undefined;

    return {
      tags: FOLLOW_UP_TAGS,
      deleteKeys: [],
      readKeys: [],
      subject: followUpSubject(followUp.value),
      body: followUp.value.text,
      redirectUrl: followUp.value.redirectUrl,
      data: {
        followUpId,
        ...followUpData(followUp.value),
        workflow: FOLLOW_UP_DUE_NOTIFICATION,
        tags: FOLLOW_UP_TAGS,
      },
    };
  }),
});
