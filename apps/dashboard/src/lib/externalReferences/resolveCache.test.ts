import {
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
} from "@reintersect/effect/schema";
import { Effect, Equal, Hash, Ref, TestClock, TestContext } from "effect";
import { describe, expect, it } from "vitest";
import { makeResolveCache, ResolveRequest } from "./resolveCache";

const ISSUE_URL = "https://linear.app/acme/issue/REI-123";

const requestOf = (scope: string, url: string) =>
  new ResolveRequest({
    orgId: "workspace-1",
    scope,
    target: { provider: "linear", identifier: "REI-123", url },
  });

const asksAfterOneMillisecond = (
  failure: ExternalReferenceRateLimited | ExternalReferenceUnavailable,
) =>
  Effect.gen(function* () {
    const asks = yield* Ref.make(0);
    const cache = yield* makeResolveCache(() =>
      Ref.update(asks, (count) => count + 1).pipe(Effect.zipRight(Effect.fail(failure))),
    );

    yield* Effect.exit(cache.get(requestOf("scope-1", ISSUE_URL)));
    yield* TestClock.adjust("1 millis");
    yield* Effect.exit(cache.get(requestOf("scope-1", ISSUE_URL)));

    return yield* Ref.get(asks);
  });

describe("resolve requests", () => {
  it("key on the scope and reference, not on the caller's link", () => {
    const request = requestOf("scope-1", `${ISSUE_URL}#comment-one`);
    const sameReference = requestOf("scope-1", `${ISSUE_URL}/new-title#comment-two`);

    expect(Equal.equals(request, sameReference)).toBe(true);
    expect(Hash.hash(request)).toBe(Hash.hash(sameReference));
    expect(Equal.equals(request, requestOf("scope-2", `${ISSUE_URL}#comment-one`))).toBe(false);
  });

  it("leave a rate limit to the provider cooldown but hold other failures for the backoff", () =>
    Effect.gen(function* () {
      expect(
        yield* asksAfterOneMillisecond(
          new ExternalReferenceRateLimited({ message: "Too many lookups", retryAt: 0 }),
        ),
      ).toBe(2);
      expect(
        yield* asksAfterOneMillisecond(
          new ExternalReferenceUnavailable({ message: "Temporary failure" }),
        ),
      ).toBe(1);
    }).pipe(Effect.provide(TestContext.TestContext), Effect.runPromise));
});
