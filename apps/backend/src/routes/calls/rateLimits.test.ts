import { RateLimiter } from "@effect/experimental";
import { HttpServerRequest } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Layer } from "effect";
import { clientAddress, consumeCallRateLimit } from "./rateLimits";

const CONTEXT_LIMIT_PER_MINUTE = 20;

const LIVE_LIMIT_PER_MINUTE = 30;

const NUDGE_LIMIT_PER_MINUTE = 6;

const MemoryRateLimiter = RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory));

interface ResolveOptions {
  readonly headers: Record<string, string>;
  readonly trustCloudflare?: boolean;
}

const resolveAddress = ({ headers, trustCloudflare = false }: ResolveOptions) =>
  clientAddress.pipe(
    Effect.provideService(
      HttpServerRequest.HttpServerRequest,
      HttpServerRequest.fromWeb(new Request("http://backend.test/call-guest/enter", { headers })),
    ),
    Effect.withConfigProvider(
      ConfigProvider.fromMap(new Map([["TRUST_CF_CONNECTING_IP", String(trustCloudflare)]])),
    ),
  );

describe("clientAddress", () => {
  it.effect("keys on the forwarded address the nearest proxy appended", () =>
    Effect.gen(function* () {
      const address = yield* resolveAddress({
        headers: { "x-forwarded-for": "203.0.113.9, 198.51.100.7" },
      });

      expect(address).toBe("198.51.100.7");
    }),
  );

  it.effect("ignores a client-supplied Cloudflare address unless it is trusted", () =>
    Effect.gen(function* () {
      const headers = { "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "198.51.100.7" };

      expect(yield* resolveAddress({ headers })).toBe("198.51.100.7");
      expect(yield* resolveAddress({ headers, trustCloudflare: true })).toBe("203.0.113.9");
    }),
  );

  it.effect("falls back to a shared bucket when no address is known", () =>
    Effect.gen(function* () {
      expect(yield* resolveAddress({ headers: {} })).toBe("unknown");
    }),
  );
});

describe("consumeCallRateLimit", () => {
  it.effect("lets a member refresh the call context twenty times a minute", () =>
    Effect.gen(function* () {
      const consume = consumeCallRateLimit({ rule: "context", subject: "member_1" });

      yield* Effect.repeatN(consume, CONTEXT_LIMIT_PER_MINUTE - 1);

      const error = yield* Effect.flip(consume);

      const otherMember = yield* Effect.exit(
        consumeCallRateLimit({ rule: "context", subject: "member_2" }),
      );

      expect(error._tag).toBe("RateLimitError");
      expect(otherMember._tag).toBe("Success");
    }).pipe(Effect.provide(MemoryRateLimiter)),
  );

  it.effect("lets a member reload the live call state thirty times a minute", () =>
    Effect.gen(function* () {
      const consume = consumeCallRateLimit({ rule: "live", subject: "member_1" });

      yield* Effect.repeatN(consume, LIVE_LIMIT_PER_MINUTE - 1);

      const error = yield* Effect.flip(consume);

      const context = yield* Effect.exit(
        consumeCallRateLimit({ rule: "context", subject: "member_1" }),
      );

      expect(error._tag).toBe("RateLimitError");
      expect(context._tag).toBe("Success");
    }).pipe(Effect.provide(MemoryRateLimiter)),
  );

  it.effect("lets a member ask absent people to join six times a minute", () =>
    Effect.gen(function* () {
      const consume = consumeCallRateLimit({ rule: "nudge", subject: "member_1" });

      yield* Effect.repeatN(consume, NUDGE_LIMIT_PER_MINUTE - 1);

      const error = yield* Effect.flip(consume);

      const live = yield* Effect.exit(consumeCallRateLimit({ rule: "live", subject: "member_1" }));

      expect(error._tag).toBe("RateLimitError");
      expect(live._tag).toBe("Success");
    }).pipe(Effect.provide(MemoryRateLimiter)),
  );
});
