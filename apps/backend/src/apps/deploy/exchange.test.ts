import { RateLimiter } from "@effect/experimental";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Cause, Duration, Effect, Exit, Layer, Option, Schema, TestClock } from "effect";
import { RegistryTestLayer, seedRegistryApp } from "#apps/registry/testFixtures";
import { GITHUB_OIDC_AUDIENCE } from "./constants";
import { exchangeGithubOidcToken } from "./exchange";
import { AppDeployGrantJson } from "./schemas";
import {
  ACME_REPOSITORY,
  COMMIT_SHA,
  githubClaims,
  githubOidcTestLayer,
  githubRepositoriesTestLayer,
  memoryRedis,
  pullRequestClaims,
  seedGithubTrust,
  signGithubOidcToken,
} from "./testFixtures";

type RedisStore = Parameters<typeof memoryRedis>[0];

const exchangeLayer = (store: RedisStore, github = githubRepositoriesTestLayer()) =>
  Layer.mergeAll(
    RegistryTestLayer,
    githubOidcTestLayer(),
    memoryRedis(store),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
    github,
  );

const sign = (overrides: Readonly<Record<string, unknown>> = {}) =>
  Effect.promise(() => signGithubOidcToken({ claims: githubClaims(overrides, 0) }));

const exchange = (appId: string, overrides: Readonly<Record<string, unknown>> = {}) =>
  Effect.flatMap(sign(overrides), (token) =>
    Effect.exit(exchangeGithubOidcToken({ appId, token })),
  );

const failureOf = <A, E>(exit: Exit.Exit<A, E>) =>
  Exit.isFailure(exit) ? Option.getOrUndefined(Cause.failureOption(exit.cause)) : undefined;

const storedGrants = (store: RedisStore) =>
  Effect.forEach(store.values(), ({ value }) => Schema.decodeUnknown(AppDeployGrantJson)(value));

const targetOf = <E>(exit: Exit.Exit<{ readonly previewOnly: boolean }, E>) =>
  Exit.match(exit, {
    onFailure: () => "refused",
    onSuccess: ({ previewOnly }) => (previewOnly ? "preview" : "production"),
  });

const storedDefaultBranch = (id: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.appGithubTrust.findUniqueOrThrow({ where: { id }, select: { defaultBranch: true } }),
  ).pipe(Effect.map(({ defaultBranch }) => defaultBranch));

describe("exchangeGithubOidcToken", () => {
  it.effect("limits how many deploy tokens one repository can mint per minute", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();

      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });

      const exits = yield* Effect.forEach(Array.from({ length: 31 }), () => exchange(app.id));

      expect(exits.filter(Exit.isSuccess)).toHaveLength(30);
      expect(exits.filter(Exit.isFailure).map(failureOf)).toMatchObject([
        { _tag: "ReintersectApiRateLimitExceededError" },
      ]);
    }).pipe(Effect.provide(exchangeLayer(new Map()))),
  );

  it.effect("mints a short-lived deploy token for a trusted repository and branch", () => {
    const store: RedisStore = new Map();

    return Effect.gen(function* () {
      const app = yield* seedRegistryApp();

      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });

      const token = yield* sign();
      const issued = yield* exchangeGithubOidcToken({ appId: app.id, token });
      const [stored] = [...store.entries()];
      const grants = yield* storedGrants(store);

      expect(issued.appId).toBe(app.id);
      expect(issued.deployToken).toMatch(/^reidep_[A-Za-z0-9_-]{43}$/);
      expect(issued.expiresAt).toEqual(new Date(Duration.toMillis(Duration.minutes(15))));
      expect(issued.previewOnly).toBe(false);
      expect(stored?.[0]).toMatch(/^reintersect:apps:deploy-token:[0-9a-f]{64}$/);
      expect(stored?.[0]).not.toContain(issued.deployToken);
      expect(stored?.[1].expire).toEqual(Duration.minutes(15));
      expect(grants).toEqual([
        {
          appId: app.id,
          workspaceId: app.organizationId,
          repository: "acme/deploys",
          repositoryId: "424242",
          ref: "refs/heads/main",
          sha: COMMIT_SHA,
          environment: null,
          baseRef: null,
          previewOnly: false,
        },
      ]);
    }).pipe(Effect.provide(exchangeLayer(store)));
  });

  it.effect("refuses other repositories, refs, environments and archived apps", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const app = yield* seedRegistryApp();
      const archived = yield* seedRegistryApp({ slug: "acme-archived" });

      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main", environment: "production" });
      yield* seedGithubTrust({ appId: archived.id });
      yield* db.app.update({ where: { id: archived.id }, data: { archivedAt: new Date(0) } });

      const trusted = yield* exchange(app.id, { environment: "production" });
      const otherRepository = yield* exchange(app.id, {
        environment: "production",
        repository_id: "777",
      });
      const otherRef = yield* exchange(app.id, {
        environment: "production",
        ref: "refs/heads/feature",
      });
      const otherEnvironment = yield* exchange(app.id, { environment: "staging" });
      const noEnvironment = yield* exchange(app.id);
      const archivedApp = yield* exchange(archived.id);
      const unknownApp = yield* exchange("app_missing");

      expect(Exit.isSuccess(trusted)).toBe(true);

      for (const refused of [
        otherRepository,
        otherRef,
        otherEnvironment,
        noEnvironment,
        archivedApp,
        unknownApp,
      ]) {
        expect(failureOf(refused)).toMatchObject({
          _tag: "ReintersectAppOidcUntrustedError",
          repository: "acme/deploys",
        });
      }
    }).pipe(Effect.provide(exchangeLayer(new Map()))),
  );

  it.effect("refuses expired tokens and tokens minted for another audience", () =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();

      yield* seedGithubTrust({ appId: app.id });

      const expiring = yield* sign({ exp: 30 });

      yield* TestClock.adjust("2 minutes");

      const expired = yield* Effect.exit(
        exchangeGithubOidcToken({ appId: app.id, token: expiring }),
      );
      const otherAudience = yield* exchange(app.id, { aud: "https://github.com/acme" });

      expect(failureOf(expired)).toMatchObject({
        _tag: "ReintersectAppOidcTokenInvalidError",
        message: "The GitHub OIDC token expired.",
      });
      expect(failureOf(otherAudience)).toMatchObject({
        _tag: "ReintersectAppOidcTokenInvalidError",
        message: `Request the GitHub OIDC token with the audience "${GITHUB_OIDC_AUDIENCE}".`,
      });
    }).pipe(Effect.provide(exchangeLayer(new Map()))),
  );

  it.effect("lets pull requests into a trusted branch mint preview-only tokens", () => {
    const store: RedisStore = new Map();

    return Effect.gen(function* () {
      const app = yield* seedRegistryApp();

      yield* seedGithubTrust({ appId: app.id, ref: "refs/heads/main" });

      const intoMain = yield* exchange(app.id, pullRequestClaims);
      const intoDevelop = yield* exchange(app.id, { ...pullRequestClaims, base_ref: "develop" });
      const targetedMain = yield* exchange(app.id, {
        event_name: "pull_request_target",
        base_ref: "main",
      });
      const grants = yield* storedGrants(store);

      expect(Exit.isSuccess(intoMain)).toBe(true);
      expect(Exit.isSuccess(targetedMain)).toBe(true);
      expect(failureOf(intoDevelop)).toMatchObject({ _tag: "ReintersectAppOidcUntrustedError" });
      expect(grants).toMatchObject([
        { ref: "refs/pull/7/merge", baseRef: "main", previewOnly: true },
        { ref: "refs/heads/main", baseRef: "main", previewOnly: true },
      ]);
    }).pipe(Effect.provide(exchangeLayer(store)));
  });

  it.effect("returns preview-only tokens for runs that can't deploy production", () => {
    const store: RedisStore = new Map();

    return Effect.gen(function* () {
      const app = yield* seedRegistryApp();

      yield* seedGithubTrust({ appId: app.id });

      const runs = yield* Effect.forEach(
        [
          { ref: "refs/heads/main" },
          { ref: "refs/tags/v1.0.0" },
          { event_name: "workflow_dispatch" },
          { ref: "refs/heads/feature" },
          { event_name: "workflow_dispatch", ref: "refs/heads/feature" },
          { event_name: "workflow_run" },
          { event_name: "issue_comment" },
          { event_name: "schedule" },
          { event_name: "merge_group", ref: "refs/heads/gh-readonly-queue/main/pr-7-0123" },
        ],
        (overrides) => exchange(app.id, overrides),
      );
      const grants = yield* storedGrants(store);

      expect(runs.map(targetOf)).toEqual([
        "production",
        "production",
        "production",
        "preview",
        "preview",
        "preview",
        "preview",
        "preview",
        "preview",
      ]);
      expect(grants.map(({ previewOnly }) => previewOnly)).toEqual([
        false,
        false,
        false,
        true,
        true,
        true,
        true,
        true,
        true,
      ]);
    }).pipe(Effect.provide(exchangeLayer(store)));
  });

  it.effect("follows a renamed default branch, so the old name stops deploying production", () => {
    const lookups: Array<string> = [];
    const renamed = { ...ACME_REPOSITORY, defaultBranch: "trunk" };

    return Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const legacy = yield* seedRegistryApp({ slug: "acme-legacy" });
      const trust = yield* seedGithubTrust({ appId: app.id });
      const legacyTrust = yield* seedGithubTrust({ appId: legacy.id, defaultBranch: null });

      const oldName = yield* exchange(app.id, { ref: "refs/heads/main" });
      const newName = yield* exchange(app.id, { ref: "refs/heads/trunk" });
      const tag = yield* exchange(app.id, { ref: "refs/tags/v1.0.0" });
      const scheduled = yield* exchange(app.id, { event_name: "schedule" });
      const filled = yield* exchange(legacy.id, { ref: "refs/heads/trunk" });
      const stored = yield* Effect.all([
        storedDefaultBranch(trust.id),
        storedDefaultBranch(legacyTrust.id),
      ]);

      expect([oldName, newName, tag, scheduled, filled].map(targetOf)).toEqual([
        "preview",
        "production",
        "production",
        "preview",
        "production",
      ]);
      expect(stored).toEqual(["trunk", "trunk"]);
      expect(lookups).toHaveLength(3);
    }).pipe(
      Effect.provide(
        exchangeLayer(
          new Map(),
          githubRepositoriesTestLayer(() => [renamed], lookups),
        ),
      ),
    );
  });

  it.effect.each([
    ["isn't visible to the workspace or public", () => []],
    [
      "resolves to another repository id",
      () => [{ ...ACME_REPOSITORY, repositoryId: "777", defaultBranch: "trunk" }],
    ],
  ] as const)("keeps the stored default branch when GitHub %s", ([, repositories]) =>
    Effect.gen(function* () {
      const app = yield* seedRegistryApp();
      const legacy = yield* seedRegistryApp({ slug: "acme-legacy" });
      const trust = yield* seedGithubTrust({ appId: app.id });
      const legacyTrust = yield* seedGithubTrust({ appId: legacy.id, defaultBranch: null });

      const stored = yield* exchange(app.id, { ref: "refs/heads/main" });
      const missing = yield* exchange(legacy.id, { ref: "refs/heads/main" });
      const branches = yield* Effect.all([
        storedDefaultBranch(trust.id),
        storedDefaultBranch(legacyTrust.id),
      ]);

      expect([stored, missing].map(targetOf)).toEqual(["production", "preview"]);
      expect(branches).toEqual(["main", null]);
    }).pipe(Effect.provide(exchangeLayer(new Map(), githubRepositoriesTestLayer(repositories)))),
  );
});
