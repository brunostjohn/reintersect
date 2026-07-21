import { describe, expect, it } from "@effect/vitest";
import { createReintersectClient } from "@reintersect/sdk";
import { Reintersect, ReintersectClient } from "@reintersect/sdk/effect";
import { Effect } from "effect";
import { DEFAULT_PLAYGROUND_BASE_URL } from "./config";
import { replyContent } from "./content";

const unavailableFetch = Object.assign(
  () => Promise.reject(new Error("The construction smoke test must not make a request.")),
  { preconnect: () => undefined },
) satisfies typeof globalThis.fetch;

describe("SDK playground", () => {
  it.effect("constructs the Effect service from the public SDK", () =>
    Effect.gen(function* () {
      const reintersect = yield* Reintersect;

      expect(reintersect.identity.whoami).toBeTypeOf("function");
      expect(reintersect.replies.create).toBeTypeOf("function");
    }).pipe(
      Effect.provide(
        ReintersectClient.layer({
          apiKey: "rei_playground_test",
          baseUrl: DEFAULT_PLAYGROUND_BASE_URL,
          fetch: unavailableFetch,
        }),
      ),
    ),
  );

  it.effect("constructs and closes the Promise client from the public SDK", () =>
    Effect.acquireUseRelease(
      Effect.sync(() =>
        createReintersectClient({
          apiKey: "rei_playground_test",
          baseUrl: DEFAULT_PLAYGROUND_BASE_URL,
          fetch: unavailableFetch,
        }),
      ),
      (reintersect) =>
        Effect.sync(() => {
          expect(reintersect.identity.whoami).toBeTypeOf("function");
          expect(reintersect.replies.create).toBeTypeOf("function");
        }),
      (reintersect) => Effect.promise(() => reintersect.close()),
    ),
  );

  it("compiles document JSX through the SDK runtime", () => {
    expect(replyContent).toBeDefined();
  });
});
