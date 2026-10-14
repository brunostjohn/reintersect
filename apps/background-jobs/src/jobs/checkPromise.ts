import { Effect, Schema } from "effect";
import { PROMISE_CHECK_JOB } from "#dmExtras/constants";
import { checkPromise } from "#dmExtras/promises/checkRun";
import { createJob } from "#lib/jobs/index";

export const CheckPromise = createJob({
  id: PROMISE_CHECK_JOB,
  payload: Schema.Struct({
    promiseId: Schema.String,
    phase: Schema.Literal("due", "overdue", "idle"),
    dueAt: Schema.NullOr(Schema.Number),
    checkKey: Schema.String,
  }),
  run: Effect.fn("CheckPromiseJob.run")(function* (payload) {
    yield* checkPromise(payload);
  }),
  concurrency: 4,
});
