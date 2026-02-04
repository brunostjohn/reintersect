import { isCuid } from "@paralleldrive/cuid2";
import { Data, Effect, Option, Schema } from "effect";

export class AssertionError extends Schema.TaggedError<AssertionError>("AssertionError")(
  "AssertionError",
  {
    message: Schema.Option(Schema.String),
  },
) {}

export const assert = Effect.fn("assert")(function* (
  condition: unknown,
  message: string = "Assertion failed",
) {
  if (!condition) {
    return yield* Effect.fail(new AssertionError({ message: Option.some(message) }));
  }
});

export class IdError extends Data.TaggedError("IdError")<{
  readonly message?: string;
}> {}

export const assertCuid = Effect.fn("assertCuid")(function* (id: string) {
  yield* assert(isCuid(id), "Invalid ID").pipe(
    Effect.mapError(() => new IdError({ message: "Invalid ID" })),
  );
});
