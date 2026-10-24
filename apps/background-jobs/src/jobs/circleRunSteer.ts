import { Effect } from "effect";
import { releaseWindow, untilDeadline, whenWindowDue } from "#circleChat/jobs/pass";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { runSteerPass } from "#circleChat/runSteer/pass";
import {
  RUN_STEER_WINDOW,
  runSteerRequestKey,
  runSteerWindowKey,
} from "#circleChat/runSteer/window";
import { CircleRunSteerDefinition } from "#jobDefinitions/circleRunSteer";
import { implementJob } from "#lib/jobs/index";

export const CircleRunSteer = implementJob(CircleRunSteerDefinition, {
  run: Effect.fn("CircleRunSteerJob.run")(function* (payload) {
    const scheduling = yield* StructuringScheduling;

    const { runId, deadlineAt } = payload;

    yield* whenWindowDue({
      key: runSteerWindowKey(runId),
      timing: RUN_STEER_WINDOW,
      deadlineAt,
      digest: runSteerPass({ runId, requestKey: runSteerRequestKey(payload) }).pipe(
        Effect.tap((result) =>
          Effect.annotateCurrentSpan({ "circle_chat.run_steer.result": result }),
        ),
        Effect.as(true),
      ),
      reschedule: (window) =>
        Effect.flatMap(untilDeadline(window.deadlineAt), (delayMs) =>
          scheduling.runSteer({ payload: { runId, deadlineAt: window.deadlineAt }, delayMs }),
        ),
    });
  }),
  onFinalFailure: ({ runId, deadlineAt }) =>
    releaseWindow({ key: runSteerWindowKey(runId), deadlineAt }),
});
