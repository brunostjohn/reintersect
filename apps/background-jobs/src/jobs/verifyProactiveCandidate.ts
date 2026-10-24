import { Effect, Option } from "effect";
import { detectionLabel } from "#circleChat/proactive/detect";
import { verifyProactiveCandidate } from "#circleChat/proactive/verify";
import { VerifyProactiveCandidateDefinition } from "#jobDefinitions/verifyProactiveCandidate";
import { implementJob } from "#lib/jobs/index";

export const VerifyProactiveCandidate = implementJob(VerifyProactiveCandidateDefinition, {
  run: Effect.fn("VerifyProactiveCandidateJob.run")(function* (payload) {
    const result = yield* verifyProactiveCandidate(payload);

    yield* Effect.annotateCurrentSpan({
      "circle_chat.proactive.result": Option.match(result, {
        onNone: () => "circle_closed",
        onSome: detectionLabel,
      }),
    });
  }),
});
