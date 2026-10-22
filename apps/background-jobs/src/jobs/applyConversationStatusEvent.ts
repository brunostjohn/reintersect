import { Effect } from "effect";
import { applyStatusEvent } from "#circleChat/status/event";
import { statusEventKey } from "#circleChat/status/schema";
import { ApplyConversationStatusEventDefinition } from "#jobDefinitions/applyConversationStatusEvent";
import { implementJob } from "#lib/jobs/index";

export const ApplyConversationStatusEvent = implementJob(ApplyConversationStatusEventDefinition, {
  run: Effect.fn("jobs.applyConversationStatusEvent")(function* (payload) {
    yield* applyStatusEvent({
      ...payload,
      requestKey: `apply-conversation-status-event-${statusEventKey(payload)}`,
    });
  }),
});
