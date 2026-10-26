import { m } from "@reintersect/copy/messages";
import { Effect, Option, Schema } from "effect";
import { connectCallSummaryReadySignals } from "#activity/signals/callMirrors";
import { createNotification } from "#lib/notifications/index";
import {
  loadCallMirrorNotificationContent,
  resolveCallMirrorRecipients,
} from "#notifications/connectCallContent";

const WORKFLOW = "connect-call-summary-ready";

const ConnectCallSummaryReadyPayload = Schema.Struct({ mirrorId: Schema.String });

type ConnectCallSummaryReadyPayload = typeof ConnectCallSummaryReadyPayload.Type;

export const ConnectCallSummaryReadyNotification = createNotification({
  id: "connect-call-summary-ready",
  activity: connectCallSummaryReadySignals,
  payload: ConnectCallSummaryReadyPayload,
  membersToNotify: ({ mirrorId }: ConnectCallSummaryReadyPayload) =>
    resolveCallMirrorRecipients({ mirrorId, excludedMemberIds: [] }),
  create: Effect.fn("ConnectCallSummaryReadyNotification.create")(function* ({
    mirrorId,
  }: ConnectCallSummaryReadyPayload) {
    const content = yield* loadCallMirrorNotificationContent(mirrorId);

    if (Option.isNone(content) || content.value.mirror.summary === null) return;

    const { mirror, callTitle, conversationTitle, data, deleteKeys, readKeys, redirectUrl } =
      content.value;
    const headline =
      mirror.summary?.headline.trim() || m.connect_call_notify_summary_ready_headline();

    return {
      tags: data.tags,
      deleteKeys,
      readKeys,
      subject:
        callTitle === undefined
          ? m.connect_call_notify_summary_ready({ conversation: conversationTitle })
          : m.connect_call_notify_summary_ready_titled({ title: callTitle }),
      body: callTitle === undefined ? headline : `${conversationTitle}\n${headline}`,
      data: { ...data, workflow: WORKFLOW },
      redirectUrl,
    };
  }),
});
