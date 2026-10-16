import { BackgroundJobs } from "@reintersect/background-jobs";
import { defer } from "@reintersect/effect/utils";
import { Effect } from "effect";
import { workspaceHasLiveApp } from "./chatStructure";

const EVENT_JOB_ATTEMPTS = 5;

interface ScheduleAppConversationEventsOptions {
  readonly kind: "post" | "reply";
  readonly id: string;
  readonly orgId: string;
}

export const scheduleAppConversationEvents = Effect.fn("appEvents.scheduleConversation")(
  function* ({ kind, id, orgId }: ScheduleAppConversationEventsOptions) {
    const schedule = yield* BackgroundJobs;

    const live = yield* workspaceHasLiveApp(orgId);

    yield* schedule("emit-app-conversation-events", {
      payload: { kind, id },
      idempotencyKey: `${kind}-${id}`,
      attempts: EVENT_JOB_ATTEMPTS,
      backoff: { type: "exponential", delay: 2000, jitter: 0.2 },
    }).pipe(
      defer,
      Effect.when(() => live),
    );
  },
);
