import { Array, Effect, Option, pipe, Schema } from "effect";
import { jobDefinitions } from "#jobDefinitionsList";

export const encodeJobPayload = Effect.fn("jobRegistry.encodeJobPayload")(function* (
  jobId: string,
  payload: unknown,
) {
  const payloadSchema = yield* pipe(
    jobDefinitions,
    Array.findFirst((job) => job.id === jobId),
    Option.map((job) => job.payload as Schema.Schema<unknown, unknown>),
  );

  return yield* Schema.encode(payloadSchema)(payload);
});
