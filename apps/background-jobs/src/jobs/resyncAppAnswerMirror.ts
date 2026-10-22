import { resyncAppAnswerMirror } from "@reintersect/effect/services";
import { Effect } from "effect";
import { ResyncAppAnswerMirrorDefinition } from "#jobDefinitions/resyncAppAnswerMirror";
import { implementJob } from "#lib/jobs/index";

export const ResyncAppAnswerMirror = implementJob(ResyncAppAnswerMirrorDefinition, {
  run: Effect.fn("jobs.resyncAppAnswerMirror")(function* ({ messageId }) {
    yield* resyncAppAnswerMirror(messageId);
  }),
});
