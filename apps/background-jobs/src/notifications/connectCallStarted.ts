import { m } from "@reintersect/copy/messages";
import { Effect, Option, pipe, Schema } from "effect";
import { connectCallStartedSignals } from "#activity/signals/callMirrors";
import { createNotification } from "#lib/notifications/index";
import {
  loadCallMirrorNotificationContent,
  resolveCallMirrorRecipients,
} from "#notifications/connectCallContent";

const WORKFLOW = "connect-call-started";

const ConnectCallStartedPayload = Schema.Struct({ mirrorId: Schema.String });

type ConnectCallStartedPayload = typeof ConnectCallStartedPayload.Type;

export const ConnectCallStartedNotification = createNotification({
  id: "connect-call-started",
  activity: connectCallStartedSignals,
  payload: ConnectCallStartedPayload,
  membersToNotify: Effect.fn("ConnectCallStartedNotification.membersToNotify")(function* ({
    mirrorId,
  }: ConnectCallStartedPayload) {
    const content = yield* loadCallMirrorNotificationContent(mirrorId);
    const localStarter = pipe(
      content,
      Option.flatMap(({ starter }) => starter),
      Option.flatMap(({ memberId }) => Option.fromNullable(memberId)),
    );

    return yield* resolveCallMirrorRecipients({
      mirrorId,
      excludedMemberIds: Option.toArray(localStarter),
    });
  }),
  create: Effect.fn("ConnectCallStartedNotification.create")(function* ({
    mirrorId,
  }: ConnectCallStartedPayload) {
    const content = yield* loadCallMirrorNotificationContent(mirrorId);

    if (Option.isNone(content) || content.value.mirror.status !== "live") return;

    const {
      mirror,
      callTitle,
      conversationTitle,
      starter,
      starterName,
      data,
      deleteKeys,
      readKeys,
      redirectUrl,
    } = content.value;
    const circle = `${mirror.team.emoji}${mirror.team.name}`;

    return {
      tags: data.tags,
      deleteKeys,
      readKeys,
      subject:
        callTitle === undefined
          ? m.connect_call_notify_started({ starter: starterName, circle })
          : m.connect_call_notify_started_titled({
              starter: starterName,
              title: callTitle,
              circle,
            }),
      body: conversationTitle,
      avatar: Option.getOrUndefined(
        Option.flatMap(starter, ({ avatarUrl }) => Option.fromNullable(avatarUrl)),
      ),
      data: { ...data, workflow: WORKFLOW },
      redirectUrl,
    };
  }),
});
