import { Effect } from "effect";
import { verifyProactiveCandidate } from "#circleChat/proactive/verify";
import { VerifyProactiveCandidateDefinition } from "#jobDefinitions/verifyProactiveCandidate";
import { implementJob } from "#lib/jobs/index";

export const VerifyProactiveCandidate = implementJob(VerifyProactiveCandidateDefinition, {
  run: Effect.fn("VerifyProactiveCandidateJob.run")(function* (payload) {
    const result = yield* verifyProactiveCandidate(payload);

    yield* Effect.annotateCurrentSpan({
      "circle_chat.proactive.result": result._tag === "Skipped" ? result.reason : result.verdict,
    });
  }),
});
