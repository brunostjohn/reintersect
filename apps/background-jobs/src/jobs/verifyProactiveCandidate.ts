import { Effect, Schema } from "effect";
import { ProactiveCandidateSchema } from "#circleChat/proactive/candidate";
import { verifyProactiveCandidate } from "#circleChat/proactive/verify";
import { createJob } from "#lib/jobs/index";

export const VerifyProactiveCandidate = createJob({
  id: "verify-proactive-candidate",
  payload: Schema.Struct({
    teamId: Schema.String,
    requestKey: Schema.String,
    candidate: ProactiveCandidateSchema,
  }),
  run: Effect.fn("VerifyProactiveCandidateJob.run")(function* (payload) {
    const result = yield* verifyProactiveCandidate(payload);

    yield* Effect.annotateCurrentSpan({
      "circle_chat.proactive.result": result._tag === "Skipped" ? result.reason : result.verdict,
    });
  }),
});
