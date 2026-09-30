import { Effect, Runtime, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { runAtFetchBoundary } from "./fetchBoundary.ts";

class Missing extends Schema.TaggedError<Missing>()("Missing", {}) {}

const run = runAtFetchBoundary(Runtime.defaultRuntime);

describe("runAtFetchBoundary", () => {
  it("resolves with the effect's value", async () => {
    await expect(run(Effect.succeed(42))).resolves.toBe(42);
  });

  it("rethrows a defect as the original error so abort detection still works", async () => {
    const abort = new DOMException("The operation was aborted.", "AbortError");

    const rejection = await run(Effect.die(abort).pipe(Effect.withSpan("fetch"))).catch(
      (error: unknown) => error,
    );

    expect(rejection).toBeInstanceOf(Error);
    expect(rejection).toHaveProperty("name", "AbortError");
  });

  it("rethrows a typed failure as the failure itself", async () => {
    const rejection = await run(Effect.fail(new Missing())).catch((error: unknown) => error);

    expect(rejection).toBeInstanceOf(Missing);
  });
});
