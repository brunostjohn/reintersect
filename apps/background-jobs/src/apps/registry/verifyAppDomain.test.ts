import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AppDomainPendingError, AppDomainResolver } from "@reintersect/effect/services";
import { createAllDbsLayer, seedApp } from "@reintersect/zero/test";
import { Effect, Exit, Layer, Option } from "effect";
import { VerifyAppDomain } from "#apps/registry/verifyAppDomain";

const CHALLENGE = "_reintersect-challenge.acme.example.com";

const published = new Map<string, ReadonlyArray<string>>();

const TestLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.succeed(
    AppDomainResolver,
    AppDomainResolver.make({
      resolveTxt: (hostname) => Effect.succeed([...(published.get(hostname) ?? [])]),
    }),
  ),
);

describe("VerifyAppDomain", () => {
  it.effect("fails while the TXT record is missing so the queue retries, then verifies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { appId } = yield* seedApp();
      const domain = yield* db.appDomain.create({
        data: { appId, domain: "acme.example.com", method: "DnsTxt", token: "tok" },
      });

      const pending = yield* Effect.exit(
        VerifyAppDomain.run({ domainId: domain.id }, Option.none()),
      );

      published.set(CHALLENGE, ["reintersect-app-verification=tok"]);

      yield* VerifyAppDomain.run({ domainId: domain.id }, Option.none());
      const stored = yield* db.appDomain.findUniqueOrThrow({ where: { id: domain.id } });

      expect(pending).toStrictEqual(Exit.fail(new AppDomainPendingError({ domainId: domain.id })));
      expect(stored.verifiedAt).toBeInstanceOf(Date);
      expect(stored.lastCheckedAt).toStrictEqual(stored.verifiedAt);
    }).pipe(Effect.ensuring(Effect.sync(() => published.clear())), Effect.provide(TestLayer)),
  );

  it.effect("finishes quietly when the domain was removed before the check", () =>
    Effect.gen(function* () {
      const result = yield* Effect.exit(
        VerifyAppDomain.run({ domainId: "removed-domain" }, Option.none()),
      );

      expect(Exit.isSuccess(result)).toBe(true);
    }).pipe(Effect.provide(TestLayer)),
  );
});
