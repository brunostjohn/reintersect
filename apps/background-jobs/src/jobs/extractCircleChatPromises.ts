import { Clock, Effect } from "effect";
import { untilDeadline, whenWindowDue } from "#circleChat/jobs/pass";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { runCirclePromiseLane } from "#dmExtras/promises/circleChat";
import {
  CIRCLE_CHAT_PROMISES_JOB,
  CIRCLE_CHAT_PROMISES_WINDOW,
  circleChatPromisesWindowKey,
} from "#dmExtras/promises/lane";
import { ExtractCircleChatPromisesDefinition } from "#jobDefinitions/extractCircleChatPromises";
import { implementJob } from "#lib/jobs/index";

export const ExtractCircleChatPromises = implementJob(ExtractCircleChatPromisesDefinition, {
  run: Effect.fn("ExtractCircleChatPromisesJob.run")(function* ({ teamId, deadlineAt }) {
    const scheduling = yield* StructuringScheduling;

    yield* whenWindowDue({
      key: circleChatPromisesWindowKey(teamId),
      timing: CIRCLE_CHAT_PROMISES_WINDOW,
      deadlineAt,
      digest: Effect.gen(function* () {
        const nowMs = yield* Clock.currentTimeMillis;

        yield* runCirclePromiseLane({
          teamId,
          nowMs,
          requestKey: `${CIRCLE_CHAT_PROMISES_JOB}-${teamId}-${deadlineAt}`,
        });

        return true;
      }),
      reschedule: (window) =>
        Effect.flatMap(untilDeadline(window.deadlineAt), (delayMs) =>
          scheduling.promises({ payload: { teamId, deadlineAt: window.deadlineAt }, delayMs }),
        ),
    });
  }),
});
