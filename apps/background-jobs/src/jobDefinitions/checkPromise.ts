import { Schema } from "effect";
import { PROMISE_CHECK_JOB } from "#dmExtras/constants";
import { defineJob } from "#lib/jobs/defineJob";

export const CheckPromiseDefinition = defineJob({
  id: PROMISE_CHECK_JOB,
  payload: Schema.Struct({
    promiseId: Schema.String,
    phase: Schema.Literal("due", "overdue", "idle"),
    dueAt: Schema.NullOr(Schema.Number),
    checkKey: Schema.String,
  }),
  concurrency: 4,
});
