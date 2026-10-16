import type { WorkspaceIntegrationMetadataPayload } from "@reintersect/database";
import type { ConnectorResourceSyncReason } from "#memory/connectorScheduling";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  ConnectorResources,
  GithubReferences,
  GranolaClient,
  GranolaReferences,
  LinearIssues,
  WorkspaceIntegrations,
} from "@reintersect/effect/services";
import {
  AppSecretsEncryptionTestLayer,
  ReferenceProvidersTestLayer,
} from "@reintersect/effect/test";
import { createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option, TestClock } from "effect";
import { afterEach, vi } from "vitest";
import { SyncConnectorResource } from "#jobs/syncConnectorResource";
import { ConnectorScheduling } from "#memory/connectorScheduling";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";
const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";
const PULL_REQUEST_ENDPOINT = "/pulls/12";

const NOW = new Date("2026-09-22T12:00:00.000Z");

const pullRequestBody = {
  number: 12,
  title: "Cap the memory window",
  body: "The extraction window now stops at 60000 characters.",
  html_url: PULL_REQUEST_URL,
  state: "closed",
  merged: true,
  merged_at: "2026-09-17T09:00:00.000Z",
  draft: false,
  created_at: "2026-09-15T10:00:00.000Z",
  updated_at: "2026-09-17T10:00:00.000Z",
  user: { login: "brunostjohn", name: "Bruno St John", avatar_url: "https://avatars/1" },
  base: { ref: "dev", repo: { full_name: "reintersect/reintersect" } },
  head: { ref: "memory-window", sha: "a".repeat(40) },
  additions: 30,
  deletions: 4,
  changed_files: 2,
};

const jsonReply = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const answers = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  vi.spyOn(globalThis, "fetch").mockImplementation((input) =>
    Promise.resolve(
      body === pullRequestBody && !String(input).endsWith(PULL_REQUEST_ENDPOINT)
        ? jsonReply({ message: "Not Found" }, 404)
        : new Response(JSON.stringify(body), {
            status,
            headers: { "content-type": "application/json", ...headers },
          }),
    ),
  );

const pullRequestReads = (fetched: ReturnType<typeof answers>) =>
  fetched.mock.calls.filter(([input]) => String(input).endsWith(PULL_REQUEST_ENDPOINT));

afterEach(() => {
  vi.restoreAllMocks();
});

const IntegrationsStub = Layer.succeed(WorkspaceIntegrations, {
  ensureFreshForOrg: () => Effect.succeed([]),
} as never);

const SchedulingStub = Layer.succeed(ConnectorScheduling, {
  scheduleConnectorMemory: () => Effect.void,
  scheduleConnectorImport: () => Effect.void,
  scheduleConnectorMemoryRetraction: () => Effect.void,
  scheduleConnectorResourceResolve: () => Effect.void,
  scheduleConnectorResourceSync: () => Effect.void,
  scheduleMemoryConsolidation: () => Effect.void,
  scheduleConnectorWriteBack: () => Effect.void,
  scheduleResourceWriteBack: () => Effect.void,
  scheduleReferenceContext: () => Effect.void,
  scheduleReferenceContextRefresh: () => Effect.void,
});

const dbLayer = createAllDbsLayer({ seed: true });

const granolaClientLayer = GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer));

const providerDependencies = Layer.mergeAll(
  dbLayer,
  IntegrationsStub,
  FetchHttpClient.layer,
  AppSecretsEncryptionTestLayer,
);

const fetcherLayers = Layer.mergeAll(
  GithubReferences.Default.pipe(Layer.provide(providerDependencies)),
  LinearIssues.Default.pipe(Layer.provide(providerDependencies)),
  GranolaReferences.Default.pipe(
    Layer.provide(Layer.merge(providerDependencies, granolaClientLayer)),
  ),
  ReferenceProvidersTestLayer,
);

const testLayer = Layer.mergeAll(
  dbLayer,
  IntegrationsStub,
  SchedulingStub,
  granolaClientLayer,
  ConnectorResources.Default.pipe(Layer.provide(Layer.merge(dbLayer, fetcherLayers))),
);

const seedIntegration = Effect.fn("test.seedIntegration")(function* (
  metadata?: WorkspaceIntegrationMetadataPayload,
) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      status: "Active",
      ...(metadata === undefined ? {} : { metadata }),
      githubProviderSpecifics: {
        create: {
          installationId: "991122",
          accessToken: "ghs_installation_token",
          expiresAt: new Date(9_999_999_999_999),
        },
      },
    },
  });
});

interface SeedRecordOptions {
  readonly goneAt?: Date;
  readonly syncedAt?: Date;
}

const seedRecord = Effect.fn("test.seedRecord")(function* (options: SeedRecordOptions = {}) {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      externalRef: PULL_REQUEST_REF,
      url: PULL_REQUEST_URL,
      title: "Pull request reintersect/reintersect#12",
      description: "",
      details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 12 },
      goneAt: options.goneAt ?? null,
      syncedAt: options.syncedAt ?? null,
    },
  });
});

const record = Effect.fn("test.record")(function* () {
  const db = yield* PrismaService;

  return yield* db.connectorResource.findFirstOrThrow({
    where: { externalRef: PULL_REQUEST_REF },
    select: { goneAt: true, state: true, syncedAt: true, title: true },
  });
});

const integrationMetadata = Effect.fn("test.integrationMetadata")(function* () {
  const db = yield* PrismaService;

  const row = yield* db.workspaceIntegration.findFirstOrThrow({
    where: { organizationId: REINTERSECT_ORG_ID, provider: "Github" },
    select: { metadata: true },
  });

  return row.metadata;
});

const run = (reason: ConnectorResourceSyncReason) =>
  SyncConnectorResource.run(
    { organizationId: REINTERSECT_ORG_ID, externalRef: PULL_REQUEST_REF, reason },
    Option.none(),
  );

describe("SyncConnectorResource", () => {
  it.effect(
    "reads one record from its provider when a placeholder asks for it",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedRecord();

        const fetched = answers(pullRequestBody);

        yield* run("placeholder");

        expect(pullRequestReads(fetched)).toHaveLength(1);
        expect(yield* record()).toMatchObject({
          state: "merged",
          syncedAt: NOW,
          title: "Cap the memory window",
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a record no ledger row names alone",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();

        const fetched = answers(pullRequestBody);

        yield* run("viewer");

        expect(fetched.mock.calls).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "refuses to read a record a viewer refreshed inside the floor",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedRecord({ syncedAt: new Date(NOW.getTime() - 20_000) });

        const fetched = answers(pullRequestBody);

        yield* run("viewer");

        expect(fetched.mock.calls).toStrictEqual([]);
        expect(yield* record()).toMatchObject({ syncedAt: new Date(NOW.getTime() - 20_000) });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a record a webhook names however recently a viewer saw it",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedRecord({ syncedAt: new Date(NOW.getTime() - 20_000) });

        const fetched = answers(pullRequestBody);

        yield* run("webhook");

        expect(pullRequestReads(fetched)).toHaveLength(1);
        expect(yield* record()).toMatchObject({ syncedAt: NOW });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a record past the floor a viewer asked for again",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedRecord({ syncedAt: new Date(NOW.getTime() - 45_000) });

        const fetched = answers(pullRequestBody);

        yield* run("viewer");

        expect(pullRequestReads(fetched)).toHaveLength(1);
        expect(yield* record()).toMatchObject({ syncedAt: NOW });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "revives a tombstone a viewer opened and leaves one a placeholder named",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedRecord({ goneAt: new Date(NOW.getTime() - 60 * 60 * 1000) });

        const ignored = answers(pullRequestBody);

        yield* run("placeholder");

        expect(ignored.mock.calls).toStrictEqual([]);
        expect(yield* record()).toMatchObject({ syncedAt: null });

        const fetched = answers(pullRequestBody);

        yield* run("viewer");

        expect(pullRequestReads(fetched)).toHaveLength(1);
        expect(yield* record()).toMatchObject({ goneAt: null, syncedAt: NOW });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stores the cooldown a throttled provider named and then refuses to read it again",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedRecord();

        const throttled = answers({ message: "rate limit" }, 403, {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(Math.floor((NOW.getTime() + 15 * 60 * 1000) / 1000)),
        });

        yield* run("placeholder");

        expect(throttled.mock.calls.length).toBeGreaterThan(0);
        expect(yield* integrationMetadata()).toStrictEqual({
          github: {
            repositorySelection: null,
            targetType: null,
            rateLimitedUntil: new Date(NOW.getTime() + 15 * 60 * 1000).toISOString(),
          },
        });

        const refused = answers(pullRequestBody);

        refused.mockClear();
        yield* run("viewer");

        expect(refused.mock.calls).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "clears the cooldown once the provider answers again",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration({
          github: {
            repositorySelection: "all",
            targetType: "Organization",
            rateLimitedUntil: new Date(NOW.getTime() - 60_000).toISOString(),
          },
        });
        yield* seedRecord();

        answers(pullRequestBody);

        yield* run("placeholder");

        expect(yield* integrationMetadata()).toStrictEqual({
          github: {
            repositorySelection: "all",
            targetType: "Organization",
            rateLimitedUntil: null,
          },
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
