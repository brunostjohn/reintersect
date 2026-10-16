import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CONNECTOR_IMPORT_JOB_OPTIONS } from "@reintersect/background-jobs/memory";
import { BackgroundJobsTest } from "@reintersect/background-jobs/test";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { TransactionService } from "@reintersect/effect/clientServices";
import { Composio, sealIntegrationSecrets } from "@reintersect/effect/services";
import {
  AnalyticsTestLayer,
  AppSecretsEncryptionTestLayer,
  PosthogTest,
} from "@reintersect/effect/test";
import { ImportWindowNotAllowedError } from "@reintersect/zero/mutations";
import { Effect, Layer } from "effect";
import { createServerTestLayer, MockConfigProvider, runMutator } from "#__test__/index";
import { workspaceIntegrationsServerMutators } from "#mutations/server/workspaceIntegrations";

const ctx = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const DAY_MS = 24 * 60 * 60 * 1000;

interface RecordedRequest {
  readonly method: string;
  readonly url: string;
  readonly authorization: string;
}

const recordingFetch = (recorded: Array<RecordedRequest>) =>
  ((input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);

    recorded.push({
      method: init?.method ?? "GET",
      url: String(input),
      authorization: headers.get("authorization") ?? "",
    });

    return Promise.resolve(new Response(null, { status: 204 }));
  }) as typeof fetch;

const fakeTransaction = (integration: unknown, deleted: Array<string>) =>
  Layer.succeed(TransactionService, {
    location: "server",
    clientID: "client_1",
    mutationID: 1,
    reason: "authoritative",
    mutate: {
      workspaceIntegration: {
        delete: ({ id }: { readonly id: string }) => {
          deleted.push(id);

          return Effect.void;
        },
      },
    },
    run: () => Effect.succeed(integration),
  } as never);

interface DisconnectOptions {
  readonly provider: "Granola" | "Linear";
  readonly specifics: Record<string, unknown> | null;
}

const runDisconnect = ({ provider, specifics }: DisconnectOptions) =>
  Effect.gen(function* () {
    const recorded: Array<RecordedRequest> = [];
    const deleted: Array<string> = [];

    yield* workspaceIntegrationsServerMutators.disconnect.effect({ args: { provider }, ctx }).pipe(
      Effect.provide(
        Layer.mergeAll(
          fakeTransaction({ id: "integration_1", composioConnectedAccountId: null }, deleted),
          AnalyticsTestLayer,
          AppSecretsEncryptionTestLayer,
          Layer.succeed(Composio, {} as never),
          Layer.succeed(PrismaService, {
            workspaceIntegration: {
              findUnique: () =>
                Effect.succeed({
                  id: "integration_1",
                  organizationId: REINTERSECT_ORG_ID,
                  githubProviderSpecifics: null,
                  linearProviderSpecifics: null,
                  granolaProviderSpecifics: specifics,
                }),
            },
          } as never),
        ),
      ),
      Effect.provideService(FetchHttpClient.Fetch, recordingFetch(recorded)),
    );

    return { recorded, deleted };
  });

describe("workspace integration disconnect", () => {
  it.effect("deletes the Granola webhook with the stored key once the row is gone", () =>
    Effect.gen(function* () {
      const { recorded, deleted } = yield* runDisconnect({
        provider: "Granola",
        specifics: {
          accessToken: "grn_workspace_key",
          webhookId: "whe_1",
          webhookSecret: "whsec_1",
        },
      });

      expect(deleted).toStrictEqual(["integration_1"]);
      expect(recorded).toStrictEqual([
        {
          method: "DELETE",
          url: "https://public-api.granola.ai/v1/webhook-endpoints/whe_1",
          authorization: "Bearer grn_workspace_key",
        },
      ]);
    }),
  );

  it.effect("deletes the Granola webhook with a sealed stored key", () =>
    Effect.gen(function* () {
      const specifics = yield* sealIntegrationSecrets(
        { tier: "workspace", ownerId: REINTERSECT_ORG_ID, provider: "Granola" },
        { accessToken: "grn_workspace_key", webhookId: "whe_1", webhookSecret: "whsec_1" },
      ).pipe(Effect.provide(AppSecretsEncryptionTestLayer));

      const { recorded } = yield* runDisconnect({
        provider: "Granola",
        specifics: { ...specifics },
      });

      expect(specifics.accessToken).not.toBe("grn_workspace_key");
      expect(recorded.map(({ authorization }) => authorization)).toStrictEqual([
        "Bearer grn_workspace_key",
      ]);
    }),
  );

  it.effect("calls Granola neither without a registered webhook nor for another provider", () =>
    Effect.gen(function* () {
      const unregistered = yield* runDisconnect({
        provider: "Granola",
        specifics: { accessToken: "grn_workspace_key", webhookId: null, webhookSecret: null },
      });
      const other = yield* runDisconnect({ provider: "Linear", specifics: null });

      expect(unregistered.deleted).toStrictEqual(["integration_1"]);
      expect(unregistered.recorded).toHaveLength(0);
      expect(other.deleted).toStrictEqual(["integration_1"]);
      expect(other.recorded).toHaveLength(0);
    }),
  );
});

describe("circle connector links", () => {
  it.effect(
    "starts one ninety day import and captures the linked and unlinked outcomes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const linkedAt = Date.now();

        yield* runMutator(workspaceIntegrationsServerMutators.linkCircle, {
          args: {
            id: createId(),
            provider: "Linear",
            teamId: ALL_HANDS_TEAM_ID,
            externalId: "linear-team-1",
            externalName: "Platform",
            historyDays: 90,
          },
          ctx,
        });

        const settledAt = Date.now();
        const imports = yield* db.connectorImport.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(
          yield* db.workspaceIntegrationCircleLink.count({
            where: { organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          }),
        ).toBe(1);
        expect(imports).toHaveLength(1);
        expect(imports[0]).toMatchObject({
          provider: "Linear",
          externalId: "linear-team-1",
          teamId: ALL_HANDS_TEAM_ID,
          status: "pending",
          imported: 0,
        });
        expect(imports[0]?.runId).toHaveLength(24);
        expect(imports[0]?.sinceAt.getTime()).toBeGreaterThanOrEqual(linkedAt - 90 * DAY_MS);
        expect(imports[0]?.sinceAt.getTime()).toBeLessThanOrEqual(settledAt - 90 * DAY_MS);
        expect(yield* jobs.getScheduledJobs).toStrictEqual([
          {
            jobId: "backfill-connector-memories",
            payload: { importId: imports[0]?.id },
            idempotencyKey: `backfill-connector-memories-${imports[0]?.id}-start`,
            options: CONNECTOR_IMPORT_JOB_OPTIONS,
          },
        ]);

        yield* runMutator(workspaceIntegrationsServerMutators.unlinkCircle, {
          args: { provider: "Linear", teamId: ALL_HANDS_TEAM_ID, externalId: "linear-team-1" },
          ctx,
        });

        expect(
          yield* db.workspaceIntegrationCircleLink.count({
            where: { organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          }),
        ).toBe(0);

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual([
          "circle_connector_linked",
          "circle_connector_linked",
        ]);
        expect(captures[0]?.properties).toMatchObject({
          target_circle_id: ALL_HANDS_TEAM_ID,
          provider: "linear",
          external_id: "linear-team-1",
          linked: true,
          history_days: 90,
        });
        expect(captures[1]?.properties).toMatchObject({
          target_circle_id: ALL_HANDS_TEAM_ID,
          provider: "linear",
          external_id: "linear-team-1",
          linked: false,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("workspace connector links", () => {
  it.effect(
    "starts one thirty day import and captures the linked and unlinked outcomes",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        const linkedAt = Date.now();

        yield* runMutator(workspaceIntegrationsServerMutators.linkWorkspace, {
          args: {
            id: createId(),
            provider: "Github",
            externalId: "42",
            externalName: "reintersect/reintersect",
            historyDays: 30,
          },
          ctx,
        });

        const settledAt = Date.now();
        const imports = yield* db.connectorImport.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });

        expect(
          yield* db.workspaceIntegrationWorkspaceLink.count({
            where: { organizationId: REINTERSECT_ORG_ID },
          }),
        ).toBe(1);
        expect(imports).toHaveLength(1);
        expect(imports[0]).toMatchObject({
          provider: "Github",
          externalId: "42",
          teamId: null,
          status: "pending",
          imported: 0,
        });
        expect(imports[0]?.sinceAt.getTime()).toBeGreaterThanOrEqual(linkedAt - 30 * DAY_MS);
        expect(imports[0]?.sinceAt.getTime()).toBeLessThanOrEqual(settledAt - 30 * DAY_MS);
        expect(yield* jobs.getScheduledJobs).toStrictEqual([
          {
            jobId: "backfill-connector-memories",
            payload: { importId: imports[0]?.id },
            idempotencyKey: `backfill-connector-memories-${imports[0]?.id}-start`,
            options: CONNECTOR_IMPORT_JOB_OPTIONS,
          },
        ]);

        yield* runMutator(workspaceIntegrationsServerMutators.unlinkWorkspace, {
          args: { provider: "Github", externalId: "42" },
          ctx,
        });

        expect(
          yield* db.workspaceIntegrationWorkspaceLink.count({
            where: { organizationId: REINTERSECT_ORG_ID },
          }),
        ).toBe(0);

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual([
          "workspace_connector_linked",
          "workspace_connector_linked",
        ]);
        expect(captures[0]?.properties).toMatchObject({
          provider: "github",
          external_id: "42",
          linked: true,
          history_days: 30,
        });
        expect(captures[1]?.properties).toMatchObject({
          provider: "github",
          external_id: "42",
          linked: false,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("connector comment back", () => {
  it.effect(
    "captures the scope the switch was flipped in",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const posthog = yield* PosthogTest;

        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalId: "linear-team-1",
          },
        });
        yield* db.workspaceIntegrationCircleLink.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalId: "linear-team-1",
            teamId: ALL_HANDS_TEAM_ID,
          },
        });

        yield* runMutator(workspaceIntegrationsServerMutators.setCommentBack, {
          args: {
            provider: "Linear",
            externalId: "linear-team-1",
            teamId: null,
            commentBack: false,
          },
          ctx,
        });
        yield* runMutator(workspaceIntegrationsServerMutators.setCommentBack, {
          args: {
            provider: "Linear",
            externalId: "linear-team-1",
            teamId: ALL_HANDS_TEAM_ID,
            commentBack: false,
          },
          ctx,
        });

        expect(
          yield* db.workspaceIntegrationWorkspaceLink.count({
            where: { organizationId: REINTERSECT_ORG_ID, commentBack: false },
          }),
        ).toBe(1);
        expect(
          yield* db.workspaceIntegrationCircleLink.count({
            where: { organizationId: REINTERSECT_ORG_ID, commentBack: false },
          }),
        ).toBe(1);

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual([
          "connector_comment_back_set",
          "connector_comment_back_set",
        ]);
        expect(captures[0]?.properties).toMatchObject({
          provider: "linear",
          external_id: "linear-team-1",
          scope: "workspace",
          enabled: false,
        });
        expect(captures[1]?.properties).toMatchObject({
          provider: "linear",
          external_id: "linear-team-1",
          scope: "circle",
          enabled: false,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("connector history imports", () => {
  it.effect(
    "starts nothing when the circle or workspace link was already there",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        yield* db.workspaceIntegrationCircleLink.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalId: "linear-team-1",
            teamId: ALL_HANDS_TEAM_ID,
          },
        });
        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: { organizationId: REINTERSECT_ORG_ID, provider: "Github", externalId: "42" },
        });

        yield* runMutator(workspaceIntegrationsServerMutators.linkCircle, {
          args: {
            id: createId(),
            provider: "Linear",
            teamId: ALL_HANDS_TEAM_ID,
            externalId: "linear-team-1",
            externalName: "Platform",
            historyDays: 90,
          },
          ctx,
        });
        yield* runMutator(workspaceIntegrationsServerMutators.linkWorkspace, {
          args: {
            id: createId(),
            provider: "Github",
            externalId: "42",
            externalName: "reintersect/reintersect",
            historyDays: 30,
          },
          ctx,
        });

        expect(
          yield* db.connectorImport.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        ).toBe(0);
        expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "links without an import when no history was asked for",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        yield* runMutator(workspaceIntegrationsServerMutators.linkCircle, {
          args: {
            id: createId(),
            provider: "Linear",
            teamId: ALL_HANDS_TEAM_ID,
            externalId: "linear-team-1",
            externalName: "Platform",
            historyDays: null,
          },
          ctx,
        });

        expect(
          yield* db.workspaceIntegrationCircleLink.count({
            where: { organizationId: REINTERSECT_ORG_ID, teamId: ALL_HANDS_TEAM_ID },
          }),
        ).toBe(1);
        expect(
          yield* db.connectorImport.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        ).toBe(0);
        expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});

describe("connector history window", () => {
  it.effect(
    "widens every workspace link, reimports each one and captures the change",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        yield* db.workspaceIntegrationWorkspaceLink.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              provider: "Linear",
              externalId: "linear-team-1",
              historyDays: 30,
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              provider: "Linear",
              externalId: "linear-team-2",
              historyDays: 30,
            },
          ],
        });

        const changedAt = Date.now();

        yield* runMutator(workspaceIntegrationsServerMutators.setHistoryDays, {
          args: { provider: "Linear", externalId: null, teamId: null, historyDays: 365 },
          ctx,
        });

        const imports = yield* db.connectorImport.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
          orderBy: { externalId: "asc" },
        });

        expect(
          yield* db.workspaceIntegrationWorkspaceLink.count({
            where: { organizationId: REINTERSECT_ORG_ID, historyDays: 365 },
          }),
        ).toBe(2);
        expect(imports.map(({ externalId }) => externalId)).toStrictEqual([
          "linear-team-1",
          "linear-team-2",
        ]);
        expect(imports[0]?.sinceAt.getTime()).toBeLessThanOrEqual(changedAt - 364 * DAY_MS);
        expect(yield* jobs.getScheduledJobs).toHaveLength(2);

        const captures = yield* posthog.getCapturedEvents;

        expect(captures.map(({ event }) => event)).toEqual(["integration_history_changed"]);
        expect(captures[0]?.properties).toMatchObject({
          provider: "linear",
          scope: "default",
          days: 365,
          links: 2,
          reimport: true,
        });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "reimports one link only when the change names it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        yield* db.workspaceIntegrationCircleLink.createMany({
          data: [
            {
              organizationId: REINTERSECT_ORG_ID,
              provider: "Linear",
              externalId: "linear-team-1",
              teamId: ALL_HANDS_TEAM_ID,
              historyDays: 30,
            },
            {
              organizationId: REINTERSECT_ORG_ID,
              provider: "Linear",
              externalId: "linear-team-2",
              teamId: ALL_HANDS_TEAM_ID,
              historyDays: 30,
            },
          ],
        });

        yield* runMutator(workspaceIntegrationsServerMutators.setHistoryDays, {
          args: {
            provider: "Linear",
            externalId: "linear-team-1",
            teamId: ALL_HANDS_TEAM_ID,
            historyDays: 90,
          },
          ctx,
        });

        const imports = yield* db.connectorImport.findMany({
          where: { organizationId: REINTERSECT_ORG_ID },
        });
        const captures = yield* posthog.getCapturedEvents;

        expect(
          yield* db.workspaceIntegrationCircleLink.findMany({
            where: { organizationId: REINTERSECT_ORG_ID },
            orderBy: { externalId: "asc" },
            select: { externalId: true, historyDays: true },
          }),
        ).toStrictEqual([
          { externalId: "linear-team-1", historyDays: 90 },
          { externalId: "linear-team-2", historyDays: 30 },
        ]);
        expect(imports).toHaveLength(1);
        expect(imports[0]).toMatchObject({
          externalId: "linear-team-1",
          teamId: ALL_HANDS_TEAM_ID,
          status: "pending",
        });
        expect(yield* jobs.getScheduledJobs).toHaveLength(1);
        expect(captures[0]?.properties).toMatchObject({ scope: "link", days: 90, links: 1 });
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "starts one import per link and window, however often the change repeats",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalId: "linear-team-1",
            historyDays: 30,
          },
        });

        yield* runMutator(workspaceIntegrationsServerMutators.setHistoryDays, {
          args: { provider: "Linear", externalId: null, teamId: null, historyDays: 90 },
          ctx,
        });
        yield* runMutator(workspaceIntegrationsServerMutators.setHistoryDays, {
          args: { provider: "Linear", externalId: null, teamId: null, historyDays: 30 },
          ctx,
        });

        expect(
          yield* db.connectorImport.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        ).toBe(1);
        expect(yield* jobs.getScheduledJobs).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses a window the plan does not allow and leaves the link alone",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        yield* db.subscription.updateMany({
          where: { referenceId: REINTERSECT_ORG_ID },
          data: { status: "canceled" },
        });
        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalId: "linear-team-1",
            historyDays: 30,
          },
        });

        const rejected = yield* runMutator(workspaceIntegrationsServerMutators.setHistoryDays, {
          args: { provider: "Linear", externalId: null, teamId: null, historyDays: 365 },
          ctx,
        }).pipe(Effect.flip);

        expect(rejected).toStrictEqual(
          new ImportWindowNotAllowedError({
            provider: "Linear",
            historyDays: 365,
            allowed: [30],
          }),
        );
        expect(
          yield* db.workspaceIntegrationWorkspaceLink.count({
            where: { organizationId: REINTERSECT_ORG_ID, historyDays: 30 },
          }),
        ).toBe(1);
        expect(
          yield* db.connectorImport.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        ).toBe(0);
        expect(yield* jobs.getScheduledJobs).toStrictEqual([]);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "lets an unpaid workspace keep the thirty day window and reimport with it",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;
        const jobs = yield* BackgroundJobsTest;

        yield* db.subscription.updateMany({
          where: { referenceId: REINTERSECT_ORG_ID },
          data: { status: "canceled" },
        });
        yield* db.workspaceIntegrationWorkspaceLink.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            provider: "Linear",
            externalId: "linear-team-1",
            historyDays: 90,
          },
        });

        yield* runMutator(workspaceIntegrationsServerMutators.setHistoryDays, {
          args: { provider: "Linear", externalId: null, teamId: null, historyDays: 30 },
          ctx,
        });

        expect(
          yield* db.connectorImport.count({ where: { organizationId: REINTERSECT_ORG_ID } }),
        ).toBe(1);
        expect(yield* jobs.getScheduledJobs).toHaveLength(1);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );

  it.effect(
    "refuses to link with a window the plan does not allow",
    Effect.fn(
      function* () {
        const db = yield* PrismaService;

        yield* db.subscription.updateMany({
          where: { referenceId: REINTERSECT_ORG_ID },
          data: { status: "canceled" },
        });

        const rejected = yield* runMutator(workspaceIntegrationsServerMutators.linkWorkspace, {
          args: {
            id: createId(),
            provider: "Github",
            externalId: "42",
            externalName: "reintersect/reintersect",
            historyDays: 90,
          },
          ctx,
        }).pipe(Effect.flip);

        expect(rejected).toStrictEqual(
          new ImportWindowNotAllowedError({
            provider: "Github",
            historyDays: 90,
            allowed: [30],
          }),
        );
        expect(
          yield* db.workspaceIntegrationWorkspaceLink.count({
            where: { organizationId: REINTERSECT_ORG_ID },
          }),
        ).toBe(0);
      },
      Effect.provide(createServerTestLayer({ seed: true })),
      Effect.withConfigProvider(MockConfigProvider),
    ),
  );
});
