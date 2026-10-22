import { closeLapsedAppAnswerStream } from "@reintersect/effect/services";
import { Effect } from "effect";
import { CloseAppAnswerStreamDefinition } from "#jobDefinitions/closeAppAnswerStream";
import { implementJob } from "#lib/jobs/index";

export const CloseAppAnswerStream = implementJob(CloseAppAnswerStreamDefinition, {
  run: Effect.fn("jobs.closeAppAnswerStream")(function* ({ invocationId }) {
    yield* closeLapsedAppAnswerStream(invocationId);
  }),
});
