import type { ReintersectAppInstallPrincipal } from "@reintersect/api/apps";
import type { PushIntegrationReferenceOptions } from "./push";
import { describe, expect, it } from "@effect/vitest";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import { PrismaService, REINTERSECT_ORG_ID } from "@reintersect/database";
import { Effect } from "effect";
import { persistReferenceSnapshot } from "./persist";
import { pushIntegrationReference, revalidateIntegrationReference } from "./push";
import {
  DEPLOY_TREE,
  DEPLOY_URL,
  deployRef,
  ReferencesTestLayer,
  seedDeployApp,
  seedDeployReference,
} from "./testFixtures";

const storedReference = (appId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectorResource.findUniqueOrThrow({
      where: {
        organizationId_externalRef: {
          organizationId: REINTERSECT_ORG_ID,
          externalRef: deployRef(appId),
        },
      },
      select: { title: true, description: true, state: true, url: true, details: true },
    }),
  );

const pushAs =
  (principal: ReintersectAppInstallPrincipal) =>
  (version: number, fields: PushIntegrationReferenceOptions["payload"]["fields"]) =>
    pushIntegrationReference({
      principal,
      payload: { kind: "deployment", externalId: "dpl_1", version, fields },
    });

describe("pushIntegrationReference", () => {
  it.effect("updates a referenced app object in place with a validated block", () =>
    Effect.gen(function* () {
      const principal = yield* seedDeployApp;

      yield* seedDeployReference(principal.appId);

      const result = yield* pushIntegrationReference({
        principal,
        payload: {
          kind: "deployment",
          externalId: "dpl_1",
          version: 2,
          fields: {
            summary: "Ready in production",
            status: { state: "success", label: "Ready" },
            block: { tree: DEPLOY_TREE, actions: {} },
            url: "https://elsewhere.example.net/dpl_1",
          },
        },
      });
      const stored = yield* storedReference(principal.appId);

      expect(result).toStrictEqual({ applied: true, version: 2 });
      expect(stored).toMatchObject({
        title: "Deploy dpl_1",
        description: "Ready in production",
        state: "Ready",
        url: DEPLOY_URL,
        details: {
          _tag: "integration",
          access: "granted",
          status: { state: "success", label: "Ready" },
          block: DEPLOY_TREE,
          blockText: "Ready in production",
          revision: 2,
        },
      });
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );

  it.effect("ignores a push older than the stored revision and keeps the visibility", () =>
    Effect.gen(function* () {
      const principal = yield* seedDeployApp;

      yield* seedDeployReference(principal.appId);

      const push = pushAs(principal);
      const fresh = yield* push(5, { summary: "Ready", visibility: "public" });
      const stale = yield* push(4, { summary: "Building again" });
      const afterStale = yield* storedReference(principal.appId);
      const repeated = yield* push(5, { summary: "Ready and verified" });
      const afterRepeat = yield* storedReference(principal.appId);

      expect([fresh, stale, repeated]).toStrictEqual([
        { applied: true, version: 5 },
        { applied: false, version: 5 },
        { applied: true, version: 5 },
      ]);
      expect(afterStale).toMatchObject({
        description: "Ready",
        details: { revision: 5, visibility: "public" },
      });
      expect(afterRepeat).toMatchObject({
        description: "Ready and verified",
        details: { revision: 5, visibility: "public" },
      });
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );

  it.effect("keeps the pushed revision through a later resolve so stale pushes stay ignored", () =>
    Effect.gen(function* () {
      const principal = yield* seedDeployApp;

      yield* seedDeployReference(principal.appId);

      const push = pushAs(principal);
      const target = {
        provider: "integration" as const,
        appId: principal.appId,
        kind: "deployment",
        externalId: "dpl_1",
        identifier: `${principal.appId}:deployment:dpl_1`,
        url: DEPLOY_URL,
      };

      yield* push(5, { summary: "Ready" });
      yield* persistReferenceSnapshot({
        organizationId: REINTERSECT_ORG_ID,
        now: new Date(),
        target,
        details: {
          ...target,
          title: "Deploy dpl_1",
          description: "Ready and resolved",
          access: "granted",
          summary: "Ready and resolved",
          visibility: "public",
        },
      });

      const afterResolve = yield* storedReference(principal.appId);
      const stale = yield* push(4, { summary: "Building again" });

      expect(afterResolve).toMatchObject({
        description: "Ready and resolved",
        details: { revision: 5, visibility: "public" },
      });
      expect(stale).toStrictEqual({ applied: false, version: 5 });
      expect(yield* storedReference(principal.appId)).toMatchObject({
        description: "Ready and resolved",
      });
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );

  it.effect("keeps the newest revision when pushes for one object arrive together", () =>
    Effect.gen(function* () {
      const principal = yield* seedDeployApp;

      yield* seedDeployReference(principal.appId);

      const push = pushAs(principal);

      yield* Effect.all([push(7, { summary: "Ready" }), push(6, { summary: "Building" })], {
        concurrency: "unbounded",
      });

      expect(yield* storedReference(principal.appId)).toMatchObject({
        description: "Ready",
        details: { revision: 7 },
      });
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );

  it.effect("acknowledges a push for an object nothing references without creating it", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const principal = yield* seedDeployApp;
      const result = yield* pushIntegrationReference({
        principal,
        payload: { kind: "deployment", externalId: "dpl_1", version: 1, fields: { title: "Hi" } },
      });

      expect(result).toStrictEqual({ applied: false, version: 1 });
      expect(yield* db.connectorResource.count({ where: { provider: "Integration" } })).toBe(0);
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );

  it.effect("refuses an install without references:write and kinds its manifest lacks", () =>
    Effect.gen(function* () {
      const principal = yield* seedDeployApp;

      const unscoped = yield* pushIntegrationReference({
        principal: { ...principal, scopes: [] },
        payload: { kind: "deployment", externalId: "dpl_1", version: 1, fields: {} },
      }).pipe(Effect.exit);
      const unknownKind = yield* pushIntegrationReference({
        principal,
        payload: { kind: "incident", externalId: "1", version: 1, fields: {} },
      }).pipe(Effect.exit);

      expect(unscoped).toMatchObject({
        _tag: "Failure",
        cause: { error: { _tag: "ReintersectAppScopeMissingError", scope: "references:write" } },
      });
      expect(unknownKind).toMatchObject({
        _tag: "Failure",
        cause: { error: { _tag: "ReintersectAppReferenceKindUnknownError", kind: "incident" } },
      });
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );
});

describe("revalidateIntegrationReference", () => {
  it.effect("schedules a sync only for an object the workspace references", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const principal = yield* seedDeployApp;

      yield* revalidateIntegrationReference({
        principal,
        payload: { kind: "deployment", externalId: "dpl_1" },
      });

      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);

      yield* seedDeployReference(principal.appId);
      yield* revalidateIntegrationReference({
        principal,
        payload: { kind: "deployment", externalId: "dpl_1" },
      });

      expect(yield* jobs.getScheduledJobs).toContainEqual(
        expect.objectContaining({
          jobId: "sync-connector-resource",
          payload: {
            organizationId: REINTERSECT_ORG_ID,
            externalRef: deployRef(principal.appId),
            reason: "webhook",
          },
        }),
      );
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );

  it.effect("refuses an install without references:write", () =>
    Effect.gen(function* () {
      const jobs = yield* BackgroundJobsTest;

      const principal = yield* seedDeployApp;

      yield* seedDeployReference(principal.appId);

      const unscoped = yield* revalidateIntegrationReference({
        principal: { ...principal, scopes: [] },
        payload: { kind: "deployment", externalId: "dpl_1" },
      }).pipe(Effect.flip);

      expect(unscoped).toMatchObject({
        _tag: "ReintersectAppScopeMissingError",
        scope: "references:write",
      });
      expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
    }).pipe(Effect.provide(ReferencesTestLayer)),
  );
});
