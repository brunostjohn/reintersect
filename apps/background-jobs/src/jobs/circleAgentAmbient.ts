import { Effect } from "effect";
import { runAmbientPass } from "#circleChat/ambient/pass";
import { AMBIENT_WINDOW, ambientRequestKey, ambientWindowKey } from "#circleChat/ambient/window";
import { releaseWindow, untilDeadline, whenWindowDue } from "#circleChat/jobs/pass";
import { StructuringScheduling } from "#circleChat/jobs/scheduling";
import { CircleAgentAmbientDefinition } from "#jobDefinitions/circleAgentAmbient";
import { implementJob } from "#lib/jobs/index";
import { readQuietWindow } from "#lib/jobs/quietWindow";

export const CircleAgentAmbient = implementJob(CircleAgentAmbientDefinition, {
  run: Effect.fn("CircleAgentAmbientJob.run")(function* (payload) {
    const scheduling = yield* StructuringScheduling;

    const { teamId, deadlineAt } = payload;
    const key = ambientWindowKey(teamId);

    yield* whenWindowDue({
      key,
      timing: AMBIENT_WINDOW,
      deadlineAt,
      digest: Effect.gen(function* () {
        const stored = yield* readQuietWindow(key);

        yield* Effect.transposeMapOption(stored, ({ startedAt, lastActivityAt }) =>
          runAmbientPass({
            teamId,
            window: { fromMs: startedAt, throughMs: lastActivityAt },
            requestKey: ambientRequestKey(payload),
          }).pipe(
            Effect.tap((result) =>
              Effect.annotateCurrentSpan({ "circle_chat.ambient.result": result._tag }),
            ),
          ),
        );

        return true;
      }),
      reschedule: (window) =>
        Effect.flatMap(untilDeadline(window.deadlineAt), (delayMs) =>
          scheduling.ambient({ payload: { teamId, deadlineAt: window.deadlineAt }, delayMs }),
        ),
    });
  }),
  onFinalFailure: ({ teamId, deadlineAt }) =>
    releaseWindow({ key: ambientWindowKey(teamId), deadlineAt }),
});
