import { describe, expect, it } from "@effect/vitest";
import { Effect, Exit, Layer } from "effect";
import {
  AppDomainResolver,
  appDomainChallenge,
  appDomainChallengeMet,
  isReservedAppDomain,
} from "#services/apps/registry/domains";
import { AppDomainLookupError } from "#services/apps/registry/errors";

const resolverWith = (records: Readonly<Record<string, ReadonlyArray<string>>>) =>
  Layer.succeed(
    AppDomainResolver,
    AppDomainResolver.make({
      resolveTxt: (hostname) => Effect.succeed([...(records[hostname] ?? [])]),
    }),
  );

describe("appDomainChallenge", () => {
  it("places the token in a TXT record under the challenge label", () => {
    expect(appDomainChallenge({ domain: "example.com", token: "tok" })).toStrictEqual({
      name: "_reintersect-challenge.example.com",
      value: "reintersect-app-verification=tok",
    });
  });
});

describe("appDomainChallengeMet", () => {
  it.effect("matches the exact challenge value among unrelated records", () =>
    Effect.gen(function* () {
      const met = yield* appDomainChallengeMet({ domain: "example.com", token: "tok" });
      const wrongToken = yield* appDomainChallengeMet({ domain: "example.com", token: "other" });
      const otherDomain = yield* appDomainChallengeMet({ domain: "example.org", token: "tok" });

      expect(met).toBe(true);
      expect(wrongToken).toBe(false);
      expect(otherDomain).toBe(false);
    }).pipe(
      Effect.provide(
        resolverWith({
          "_reintersect-challenge.example.com": ["v=spf1 -all", "reintersect-app-verification=tok"],
        }),
      ),
    ),
  );

  it.effect("surfaces resolver failures instead of treating them as unverified", () =>
    Effect.gen(function* () {
      const result = yield* Effect.exit(
        appDomainChallengeMet({ domain: "example.com", token: "tok" }),
      );

      expect(result).toStrictEqual(
        Exit.fail(
          new AppDomainLookupError({
            hostname: "_reintersect-challenge.example.com",
            reason: "Unavailable",
          }),
        ),
      );
    }).pipe(
      Effect.provide(
        Layer.succeed(
          AppDomainResolver,
          AppDomainResolver.make({
            resolveTxt: (hostname) =>
              Effect.fail(new AppDomainLookupError({ hostname, reason: "Unavailable" })),
          }),
        ),
      ),
    ),
  );
});

describe("isReservedAppDomain", () => {
  it("reserves Reintersect domains and their subdomains only", () => {
    expect(isReservedAppDomain("reintersect.com")).toBe(true);
    expect(isReservedAppDomain("api.reintersect.app")).toBe(true);
    expect(isReservedAppDomain("notreintersect.com")).toBe(false);
    expect(isReservedAppDomain("example.com")).toBe(false);
  });
});
