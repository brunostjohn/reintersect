import { isCuid } from "@paralleldrive/cuid2";
import { Effect, Option, Schema } from "effect";
import { AssertionError, IdError } from "@/errors/assert";

export const Cuid2 = Schema.String.pipe(
  Schema.filter((s) => isCuid(s), { message: () => "Invalid cuid2 ID" }),
);

export const assert = Effect.fn("assert")(function* (
  condition: unknown,
  message = "Assertion failed",
) {
  if (!condition) {
    return yield* Effect.fail(new AssertionError({ message: Option.some(message) }));
  }
});

export const assertCuid = Effect.fn("assertCuid")(function* (id: string) {
  yield* assert(isCuid(id), "Invalid ID").pipe(
    Effect.mapError(() => new IdError({ message: "Invalid ID" })),
  );
});
