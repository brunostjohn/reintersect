import { Effect } from "effect";
import { NotifyConversationStatusChangeDefinition } from "#jobDefinitions/notifyConversationStatusChange";
import { implementJob } from "#lib/jobs/index";
import { notifyConversationStatusChange } from "#notifications/circleChat/statusChange";

export const NotifyConversationStatusChange = implementJob(
  NotifyConversationStatusChangeDefinition,
  {
    run: Effect.fn("NotifyConversationStatusChangeJob.run")(function* (request) {
      yield* notifyConversationStatusChange(request);
    }),
  },
);
