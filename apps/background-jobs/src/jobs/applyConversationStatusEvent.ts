import { Effect } from "effect";
import { applyStatusEvent } from "#circleChat/status/event";
import { ConversationStatusEventPayload, statusEventKey } from "#circleChat/status/schema";
import { createJob } from "#lib/jobs/index";

export const ApplyConversationStatusEvent = createJob({
  id: "apply-conversation-status-event",
  payload: ConversationStatusEventPayload,
  run: Effect.fn("jobs.applyConversationStatusEvent")(function* (payload) {
    yield* applyStatusEvent({
      ...payload,
      requestKey: `apply-conversation-status-event-${statusEventKey(payload)}`,
    });
  }),
});
