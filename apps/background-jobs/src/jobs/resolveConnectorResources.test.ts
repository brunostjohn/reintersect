import type { WorkspaceIntegrationMetadataPayload } from "@reintersect/database";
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
import { ResolveConnectorResources } from "#jobs/resolveConnectorResources";
import { ConnectorScheduling } from "#memory/connectorScheduling";

const PULL_REQUEST_REF = "github:pr:reintersect/reintersect#12";
const OTHER_PULL_REQUEST_REF = "github:pr:reintersect/reintersect#13";
const PULL_REQUEST_URL = "https://github.com/reintersect/reintersect/pull/12";

const NOW = new Date("2026-09-21T12:00:00.000Z");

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

const PULL_REQUEST_ENDPOINT = "/pulls/12";

const INTEGRATION_REF = "integration:app_deploys:deployment:dpl_1";

const jsonReply = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const answers = (body: unknown, status = 200) =>
  vi
    .spyOn(globalThis, "fetch")
    .mockImplementation((input) =>
      Promise.resolve(
        body === pullRequestBody && !String(input).endsWith(PULL_REQUEST_ENDPOINT)
          ? jsonReply({ message: "Not Found" }, 404)
          : jsonReply(body, status),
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

const scheduled: Array<string> = [];

const SchedulingStub = Layer.succeed(ConnectorScheduling, {
  scheduleConnectorMemory: () => Effect.void,
  scheduleConnectorImport: () => Effect.void,
  scheduleConnectorMemoryRetraction: ({ externalRef }) =>
    Effect.sync(() => {
      scheduled.push(`retract:${externalRef}`);
    }),
  scheduleConnectorResourceResolve: () => Effect.void,
  scheduleConnectorResourceSync: () => Effect.void,
  scheduleMemoryConsolidation: ({ organizationId }) =>
    Effect.sync(() => {
      scheduled.push(`consolidate:${organizationId}`);
    }),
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

const GRANOLA_NOTE_ID = "not_1d3tmYTlCICgjy";

const GRANOLA_REF = `granola:meeting:${GRANOLA_NOTE_ID}:2026-01-27`;

const granolaNoteBody = {
  id: GRANOLA_NOTE_ID,
  object: "note",
  title: "Quarterly yoghurt budget review",
  owner: { name: "Oat Benson", email: "oat@granola.ai" },
  created_at: "2026-01-27T15:30:00Z",
  updated_at: "2026-01-27T16:45:00Z",
  web_url: "https://notes.granola.ai/d/f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c",
  calendar_event: null,
  attendees: [],
  folder_membership: [
    { id: "fol_4y6LduVdwSKC27", object: "folder", name: "Recipes", parent_folder_id: null },
  ],
  summary_text: "We spent one hundred thousand on yoghurt.",
  summary_markdown: null,
  private_notes_text: null,
  private_notes_markdown: null,
  transcript: [],
};

const seedGranolaIntegration = Effect.fn("test.seedGranolaIntegration")(function* () {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Granola",
      status: "Active",
      granolaProviderSpecifics: { create: { accessToken: "grn_workspace_key" } },
    },
  });
});

const seedGranolaPlaceholder = Effect.fn("test.seedGranolaPlaceholder")(function* () {
  const db = yield* PrismaService;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Granola",
      externalRef: GRANOLA_REF,
      url: `https://notes.granola.ai/d/${GRANOLA_NOTE_ID}`,
      title: "Meeting on 2026-01-27",
      description: "",
      details: { _tag: "granola", noteId: GRANOLA_NOTE_ID, folderIds: [] },
      resolveAttempts: 2,
      resolveAttemptedAt: new Date(NOW.getTime() - 25 * 60 * 1000),
    },
  });
});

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

interface SeedPlaceholderOptions {
  readonly externalRef?: string;
  readonly resolveAttemptedAt?: Date;
  readonly resolveAttempts?: number;
  readonly state?: string;
  readonly syncedAt?: Date;
}

const seedPlaceholder = Effect.fn("test.seedPlaceholder")(function* (
  options: SeedPlaceholderOptions = {},
) {
  const db = yield* PrismaService;

  const externalRef = options.externalRef ?? PULL_REQUEST_REF;

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Github",
      externalRef,
      url: PULL_REQUEST_URL,
      title: `Pull request ${externalRef.slice("github:pr:".length)}`,
      description: "",
      details: { _tag: "github", repositoryFullName: "reintersect/reintersect", number: 12 },
      state: options.state ?? null,
      syncedAt: options.syncedAt ?? null,
      resolveAttemptedAt: options.resolveAttemptedAt ?? null,
      resolveAttempts: options.resolveAttempts ?? 0,
    },
  });
});

const seedSourcedMemory = Effect.fn("test.seedSourcedMemory")(function* (
  externalRef = PULL_REQUEST_REF,
) {
  const db = yield* PrismaService;

  const memory = yield* db.agentMemory.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      scopeKind: "workspace",
      scopeKey: `workspace:${REINTERSECT_ORG_ID}`,
      kind: "knowledge",
      text: `The memory window is capped, see ${externalRef}.`,
      contentHash: externalRef,
    },
    select: { id: true, updatedAt: true },
  });

  const record = yield* db.connectorResource.findUniqueOrThrow({
    where: { organizationId_externalRef: { organizationId: REINTERSECT_ORG_ID, externalRef } },
    select: { id: true },
  });

  yield* db.agentMemoryProvenance.create({
    data: {
      memoryId: memory.id,
      sourceKind: "connector",
      sourceKey: externalRef,
      externalRef,
      externalUrl: PULL_REQUEST_URL,
      connectorResourceId: record.id,
      observedAt: NOW,
    },
  });

  return memory;
});

const records = Effect.fn("test.records")(function* () {
  const db = yield* PrismaService;

  return yield* db.connectorResource.findMany({
    select: {
      externalRef: true,
      resolveAttemptedAt: true,
      resolveAttempts: true,
      state: true,
      syncedAt: true,
      title: true,
    },
    orderBy: { externalRef: "asc" },
  });
});

const run = (organizationId?: string) =>
  ResolveConnectorResources.run({ organizationId }, Option.none());

describe("ResolveConnectorResources", () => {
  it.effect(
    "reads a placeholder from its provider and stops treating it as one",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder();

        answers(pullRequestBody);

        yield* run(REINTERSECT_ORG_ID);

        expect(yield* records()).toMatchObject([
          {
            externalRef: PULL_REQUEST_REF,
            resolveAttemptedAt: null,
            resolveAttempts: 0,
            state: "merged",
            syncedAt: NOW,
            title: "Cap the memory window",
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts a pull request the provider hides behind a 404 as an attempt, never a deletion",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder();

        answers({ message: "Not Found" }, 404);

        yield* run();

        expect(yield* records()).toMatchObject([
          { externalRef: PULL_REQUEST_REF, resolveAttempts: 1, syncedAt: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "waits for a second gone answer before tombstoning a record and retracting its memories",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        scheduled.length = 0;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder();
        yield* seedSourcedMemory();

        answers({ message: "Gone" }, 410);

        yield* run();

        expect(yield* records()).toMatchObject([{ resolveAttempts: 1, syncedAt: null }]);
        expect(scheduled).toStrictEqual([]);

        yield* TestClock.setTime(NOW.getTime() + 11 * 60 * 1000);
        yield* run();

        expect(
          yield* db.connectorResource.findFirstOrThrow({
            where: { externalRef: PULL_REQUEST_REF },
            select: { goneAt: true, syncedAt: true },
          }),
        ).toStrictEqual({ goneAt: new Date(NOW.getTime() + 11 * 60 * 1000), syncedAt: null });
        expect(scheduled).toStrictEqual([`retract:${PULL_REQUEST_REF}`]);

        const answered = answers({ message: "Gone" }, 410);

        answered.mockClear();
        yield* TestClock.setTime(NOW.getTime() + 22 * 60 * 1000);
        yield* run();

        expect(answered.mock.calls).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stops reading a provider that refused the workspace token and records the loss",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder();
        yield* seedPlaceholder({ externalRef: OTHER_PULL_REQUEST_REF });

        const fetched = answers({ message: "Bad credentials" }, 401);

        yield* run();

        expect(fetched.mock.calls).toHaveLength(1);
        expect(yield* records()).toMatchObject([
          { externalRef: PULL_REQUEST_REF, resolveAttempts: 0, syncedAt: null },
          { externalRef: OTHER_PULL_REQUEST_REF, resolveAttempts: 0, syncedAt: null },
        ]);
        expect(
          yield* db.workspaceIntegration.findFirstOrThrow({
            where: { organizationId: REINTERSECT_ORG_ID, provider: "Github" },
            select: { refreshFailedAt: true },
          }),
        ).toMatchObject({ refreshFailedAt: expect.any(Date) });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "counts an attempt the provider could not answer and backs the next one off",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder();

        const fetched = answers({ message: "Server error" }, 500);

        yield* run();

        expect(yield* records()).toMatchObject([
          { resolveAttemptedAt: NOW, resolveAttempts: 1, syncedAt: null },
        ]);

        yield* run();

        expect(fetched.mock.calls).toHaveLength(1);
        expect(yield* records()).toMatchObject([{ resolveAttempts: 1 }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a record again once its backoff has run out",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder({
          resolveAttemptedAt: new Date(NOW.getTime() - 11 * 60 * 1000),
          resolveAttempts: 1,
        });

        const fetched = answers(pullRequestBody);

        yield* run();

        expect(pullRequestReads(fetched)).toHaveLength(1);
        expect(yield* records()).toMatchObject([{ syncedAt: NOW, title: "Cap the memory window" }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves a freshly synchronized record alone",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder({ syncedAt: new Date(NOW.getTime() - 60_000) });

        const fetched = answers(pullRequestBody);

        yield* run();

        expect(fetched.mock.calls).toStrictEqual([]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "reads a record its provider has not answered for a week",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder({ syncedAt: new Date(NOW.getTime() - 8 * 24 * 60 * 60 * 1000) });

        const fetched = answers(pullRequestBody);

        yield* run();

        expect(pullRequestReads(fetched)).toHaveLength(1);
        expect(yield* records()).toMatchObject([{ syncedAt: NOW }]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
  it.effect(
    "reconciles a record memories depend on a day after its last synchronization",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder({ syncedAt: new Date(NOW.getTime() - 25 * 60 * 60 * 1000) });
        yield* seedPlaceholder({
          externalRef: OTHER_PULL_REQUEST_REF,
          syncedAt: new Date(NOW.getTime() - 25 * 60 * 60 * 1000),
        });
        yield* seedSourcedMemory();

        const fetched = answers(pullRequestBody);

        yield* run();

        expect(pullRequestReads(fetched)).toHaveLength(1);
        expect(yield* records()).toMatchObject([
          { externalRef: PULL_REQUEST_REF, syncedAt: NOW },
          {
            externalRef: OTHER_PULL_REQUEST_REF,
            syncedAt: new Date(NOW.getTime() - 25 * 60 * 60 * 1000),
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "queues consolidation once for the memories an item that closed sourced",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        scheduled.length = 0;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder({
          state: "open",
          syncedAt: new Date(NOW.getTime() - 25 * 60 * 60 * 1000),
        });

        const memory = yield* seedSourcedMemory();

        answers(pullRequestBody);

        yield* run();

        expect(scheduled).toStrictEqual([`consolidate:${REINTERSECT_ORG_ID}`]);
        expect(
          yield* db.agentMemory.findUniqueOrThrow({
            where: { id: memory.id },
            select: { updatedAt: true },
          }),
        ).toStrictEqual({ updatedAt: NOW });

        yield* TestClock.setTime(NOW.getTime() + 26 * 60 * 60 * 1000);
        yield* run();

        expect(scheduled).toStrictEqual([`consolidate:${REINTERSECT_ORG_ID}`]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "retracts the memories a confirmed tombstone was the only source of",
    () =>
      Effect.gen(function* () {
        scheduled.length = 0;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration();
        yield* seedPlaceholder({
          resolveAttempts: 1,
          resolveAttemptedAt: new Date(NOW.getTime() - 11 * 60 * 1000),
        });
        yield* seedSourcedMemory();

        answers({ message: "Gone" }, 410);

        yield* run();

        expect(scheduled).toStrictEqual([`retract:${PULL_REQUEST_REF}`]);
        expect(yield* records()).toMatchObject([
          { externalRef: PULL_REQUEST_REF, resolveAttempts: 2, syncedAt: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
  it.effect(
    "leaves every record of a provider the workspace is cooling down",
    () =>
      Effect.gen(function* () {
        yield* TestClock.setTime(NOW.getTime());
        yield* seedIntegration({
          github: {
            repositorySelection: null,
            targetType: null,
            rateLimitedUntil: new Date(NOW.getTime() + 15 * 60 * 1000).toISOString(),
          },
        });
        yield* seedPlaceholder();
        yield* seedPlaceholder({ externalRef: OTHER_PULL_REQUEST_REF });

        const fetched = answers(pullRequestBody);

        yield* run();

        expect(fetched.mock.calls).toStrictEqual([]);
        expect(yield* records()).toMatchObject([
          { externalRef: PULL_REQUEST_REF, resolveAttempts: 0, syncedAt: null },
          { externalRef: OTHER_PULL_REQUEST_REF, resolveAttempts: 0, syncedAt: null },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
  it.effect(
    "catches up a Granola record that still carries a fabricated note link",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedGranolaIntegration();
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Granola",
            externalRef: GRANOLA_REF,
            url: `https://notes.granola.ai/d/${GRANOLA_NOTE_ID}`,
            title: "Quarterly yoghurt budget review",
            description: "",
            details: { _tag: "granola", noteId: GRANOLA_NOTE_ID, folderIds: [] },
            syncedAt: new Date(NOW.getTime() - 48 * 60 * 60 * 1000),
          },
        });

        answers(granolaNoteBody);

        yield* run(REINTERSECT_ORG_ID);

        expect(
          yield* db.connectorResource.findFirstOrThrow({
            where: { externalRef: GRANOLA_REF },
            select: { url: true },
          }),
        ).toStrictEqual({ url: "https://notes.granola.ai/d/f3e45e0f-24cc-480b-9a6c-8b1f5e3d7a2c" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
  it.effect(
    "reads a Granola meeting placeholder through the note the reference names",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedGranolaIntegration();
        yield* seedGranolaPlaceholder();

        const fetched = answers(granolaNoteBody);

        yield* run(REINTERSECT_ORG_ID);

        expect(fetched.mock.calls).toHaveLength(1);
        expect(String(fetched.mock.calls[0]?.[0])).toContain(
          `https://public-api.granola.ai/v1/notes/${GRANOLA_NOTE_ID}`,
        );
        expect(
          yield* db.connectorResource.findFirstOrThrow({
            where: { externalRef: GRANOLA_REF },
            select: {
              title: true,
              description: true,
              state: true,
              syncedAt: true,
              resolveAttempts: true,
            },
          }),
        ).toStrictEqual({
          title: "Quarterly yoghurt budget review",
          description: "We spent one hundred thousand on yoghurt.",
          state: null,
          syncedAt: NOW,
          resolveAttempts: 0,
        });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
  it.effect(
    "leaves a Granola connection that needs reconnecting alone until it reconnects",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const granolaWhere = {
          organizationId_provider: { organizationId: REINTERSECT_ORG_ID, provider: "Granola" },
        } as const;

        yield* TestClock.setTime(NOW.getTime());
        yield* seedGranolaIntegration();
        yield* seedGranolaPlaceholder();
        yield* db.workspaceIntegration.update({
          where: granolaWhere,
          data: { refreshFailedAt: new Date(NOW.getTime() - 60 * 60 * 1000) },
        });

        const fetched = answers(granolaNoteBody);

        yield* run(REINTERSECT_ORG_ID);
        yield* run(REINTERSECT_ORG_ID);

        expect(fetched.mock.calls).toHaveLength(0);
        expect(yield* records()).toMatchObject([
          { externalRef: GRANOLA_REF, resolveAttempts: 2, syncedAt: null },
        ]);

        yield* db.workspaceIntegration.update({
          where: granolaWhere,
          data: { refreshFailedAt: null },
        });
        yield* run(REINTERSECT_ORG_ID);

        expect(fetched.mock.calls).toHaveLength(1);
        expect(
          yield* db.connectorResource.findFirstOrThrow({
            where: { externalRef: GRANOLA_REF },
            select: { syncedAt: true },
          }),
        ).toStrictEqual({ syncedAt: NOW });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "picks up app references that were never synchronized",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* TestClock.setTime(NOW.getTime());
        yield* db.connectorResource.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Integration",
            externalRef: INTEGRATION_REF,
            url: "https://deploys.example.com/acme/dpl_1",
            title: "Deploy dpl_1",
            description: "",
            details: { _tag: "integration" },
          },
        });

        yield* run(REINTERSECT_ORG_ID);

        expect(yield* records()).toMatchObject([
          {
            externalRef: INTEGRATION_REF,
            resolveAttemptedAt: NOW,
            resolveAttempts: 1,
            syncedAt: null,
          },
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
