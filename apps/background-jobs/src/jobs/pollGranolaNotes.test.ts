import type { ScheduledJob } from "#exports/services/jobScheduling";
import { FetchHttpClient } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  GranolaClient,
  sealIntegrationSecrets,
} from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer } from "@reintersect/effect/test";
import { PosthogTestLayer } from "@reintersect/effect/test/posthog";
import { Array, Effect, Layer, Logger, Option, TestClock } from "effect";
import { beforeEach, vi } from "vitest";
import { PollGranolaNotes } from "#jobs/pollGranolaNotes";
import { ConnectorSchedulerLive } from "#memory/connectorScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const NOW = new Date("2026-09-17T12:00:00.000Z");
const POLLED_ORGANIZATION_ID = "organization-polled";
const WEBHOOK_ORGANIZATION_ID = "organization-webhook";
const OTHER_ORGANIZATION_ID = "organization-other";
const API_KEY = "grn_polled_workspace_key";
const OTHER_API_KEY = "grn_other_workspace_key";

const flags = vi.hoisted(() => ({ extras: true }));

vi.mock("#memory/extrasFlag", async (importOriginal) => {
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...(await importOriginal<typeof import("#memory/extrasFlag")>()),
    memoryExtrasOn: () => EffectRuntime.succeed(flags.extras),
  };
});

interface IntegrationRow {
  readonly granolaProviderSpecifics: {
    readonly accessToken: string;
    readonly pollCursorAt: Date | null;
    readonly webhookId: string | null;
  };
  readonly id: string;
  readonly organizationId: string;
  readonly refreshFailedAt: Date | null;
  readonly status: string;
}

interface DueQuery {
  readonly where: {
    readonly granolaProviderSpecifics?: { readonly is?: { readonly webhookId?: string | null } };
    readonly provider?: string;
    readonly refreshFailedAt?: null;
    readonly status?: string;
  };
}

interface StampCall {
  readonly where: { readonly organizationId: string; readonly provider: string };
}

interface Capture {
  readonly event: string;
  readonly properties: Record<string, unknown>;
}

interface UpdateCall {
  readonly data: {
    readonly granolaProviderSpecifics: { readonly update: { readonly pollCursorAt: Date } };
  };
  readonly where: { readonly id: string };
}

interface RecordedRequest {
  readonly authorization: string;
  readonly url: string;
}

interface CapturedLog {
  readonly level: string;
  readonly message: unknown;
}

const integration = (
  id: string,
  organizationId: string,
  accessToken: string,
  webhookId: string | null,
  pollCursorAt: Date | null = null,
): IntegrationRow => ({
  granolaProviderSpecifics: { accessToken, pollCursorAt, webhookId },
  id,
  organizationId,
  refreshFailedAt: null,
  status: "Active",
});

const matchesDueFilter = (row: IntegrationRow, { where }: DueQuery) =>
  row.status === where.status &&
  (where.refreshFailedAt === undefined || row.refreshFailedAt === null) &&
  (where.granolaProviderSpecifics?.is?.webhookId !== null ||
    row.granolaProviderSpecifics.webhookId === null);

const note = (id: string, updatedAt: string) => ({
  id,
  title: "Weekly sync",
  owner: { name: "Ada Lovelace", email: "ada@reintersect.test" },
  created_at: "2026-09-17T11:00:00.000Z",
  updated_at: updatedAt,
});

const notesPage = (notes: ReadonlyArray<unknown>, cursor: string | null) =>
  new Response(JSON.stringify({ notes, hasMore: cursor !== null, cursor }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

const pointer = (noteId: string, updatedAt: string) => ({
  _tag: "granolaNotePointer",
  externalRef: `granola:note:${noteId}`,
  eventId: `poll:${updatedAt}`,
  noteId,
  eventType: "note.edited",
});

const searchParam = (request: RecordedRequest | undefined, name: string) =>
  request === undefined ? null : new URL(request.url).searchParams.get(name);

const pointersOf = (scheduled: ReadonlyArray<ScheduledJob>) =>
  Array.filterMap(scheduled, (job) =>
    job.jobId === "extract-connector-memories"
      ? Option.some({ event: job.payload.event, organizationId: job.payload.organizationId })
      : Option.none(),
  );

const deduplicationIdsOf = (scheduled: ReadonlyArray<ScheduledJob>) =>
  Array.filterMap(scheduled, (job) => Option.fromNullable(job.options.deduplication?.id));

interface HarnessOptions {
  readonly reply: (request: RecordedRequest) => Response;
  readonly rows: ReadonlyArray<IntegrationRow>;
}

const harness = ({ reply, rows }: HarnessOptions) => {
  const captures: Array<Capture> = [];
  const logs: Array<CapturedLog> = [];
  const queries: Array<DueQuery> = [];
  const recorded: Array<RecordedRequest> = [];
  const stamps: Array<StampCall> = [];
  const updates: Array<UpdateCall> = [];

  const fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const request = {
      authorization: new Headers(init?.headers).get("authorization") ?? "",
      url: String(input),
    };

    recorded.push(request);

    return Promise.resolve(reply(request));
  }) as typeof globalThis.fetch;

  const layer = Layer.mergeAll(
    AppSecretsEncryptionTestLayer,
    ConnectorSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
    GranolaClient.Default.pipe(Layer.provide(FetchHttpClient.layer)),
    PosthogTestLayer,
    Layer.succeed(PrismaService, {
      workspaceIntegration: {
        findMany: (query: DueQuery) => {
          queries.push(query);

          return Effect.forEach(
            rows.filter((row) => matchesDueFilter(row, query)),
            (row) =>
              sealIntegrationSecrets(
                { tier: "workspace", ownerId: row.organizationId, provider: "Granola" },
                row.granolaProviderSpecifics,
              ).pipe(Effect.map((sealed) => ({ ...row, granolaProviderSpecifics: sealed }))),
          ).pipe(Effect.provide(AppSecretsEncryptionTestLayer));
        },
        update: (call: UpdateCall) => {
          updates.push(call);

          return Effect.succeed({});
        },
        updateMany: (call: StampCall) => {
          stamps.push(call);

          return Effect.succeed({ count: 1 });
        },
      },
      member: { findFirst: () => Effect.succeed({ id: "member-owner", userId: "user-owner" }) },
    } as unknown as PrismaService),
    Layer.succeed(AnalyticsService, {
      forSubject: () => ({
        capture: (event: string, properties: Record<string, unknown>) =>
          Effect.sync(() => {
            captures.push({ event, properties });
          }),
      }),
    } as never),
    Logger.replace(
      Logger.defaultLogger,
      Logger.make(({ logLevel, message }) => {
        logs.push({ level: logLevel.label, message });
      }),
    ),
  );

  return { captures, fetch, layer, logs, queries, recorded, stamps, updates };
};

const sweep = Effect.gen(function* () {
  yield* TestClock.setTime(NOW.getTime());
  yield* PollGranolaNotes.run({}, Option.none());

  const scheduling = yield* BackgroundJobsTest;

  return yield* scheduling.getScheduledJobs;
});

describe("PollGranolaNotes", () => {
  beforeEach(() => {
    flags.extras = true;
  });

  it.effect("enqueues a pointer for every changed note and advances the poll cursor", () => {
    const { fetch, layer, queries, recorded, updates } = harness({
      reply: (request) =>
        searchParam(request, "cursor") === null
          ? notesPage(
              [
                note("not_1", "2026-09-17T11:55:00.000Z"),
                note("not_2", "2026-09-17T11:58:00.000Z"),
              ],
              "cur_1",
            )
          : notesPage([note("not_3", "2026-09-17T11:59:00.000Z")], null),
      rows: [integration("integration-polled", POLLED_ORGANIZATION_ID, API_KEY, null)],
    });

    return Effect.gen(function* () {
      const scheduled = yield* sweep;

      expect(queries[0]?.where).toStrictEqual({
        provider: "Granola",
        status: "Active",
        refreshFailedAt: null,
        granolaProviderSpecifics: { is: { webhookId: null } },
      });
      expect(searchParam(recorded[0], "updated_after")).toBe("2026-09-17T11:50:00.000Z");
      expect(searchParam(recorded[1], "cursor")).toBe("cur_1");
      expect(pointersOf(scheduled)).toStrictEqual([
        {
          event: pointer("not_1", "2026-09-17T11:55:00.000Z"),
          organizationId: POLLED_ORGANIZATION_ID,
        },
        {
          event: pointer("not_2", "2026-09-17T11:58:00.000Z"),
          organizationId: POLLED_ORGANIZATION_ID,
        },
        {
          event: pointer("not_3", "2026-09-17T11:59:00.000Z"),
          organizationId: POLLED_ORGANIZATION_ID,
        },
      ]);
      expect(deduplicationIdsOf(scheduled)).toStrictEqual([
        "connector:granola:note:not_1:poll:2026-09-17T11:55:00.000Z",
        "connector:granola:note:not_2:poll:2026-09-17T11:58:00.000Z",
        "connector:granola:note:not_3:poll:2026-09-17T11:59:00.000Z",
      ]);
      expect(updates).toStrictEqual([
        {
          where: { id: "integration-polled" },
          data: {
            granolaProviderSpecifics: {
              update: { pollCursorAt: new Date("2026-09-17T11:59:00.000Z") },
            },
          },
        },
      ]);
      expect(JSON.stringify(scheduled)).not.toContain(API_KEY);
    }).pipe(Effect.provide(layer), Effect.provideService(FetchHttpClient.Fetch, fetch));
  });

  it.effect("polls from the stored cursor and leaves the webhook workspaces alone", () => {
    const { fetch, layer, recorded, updates } = harness({
      reply: () => notesPage([], null),
      rows: [
        integration(
          "integration-polled",
          POLLED_ORGANIZATION_ID,
          API_KEY,
          null,
          new Date("2026-09-17T09:30:00.000Z"),
        ),
        integration("integration-webhook", WEBHOOK_ORGANIZATION_ID, OTHER_API_KEY, "whe_1"),
      ],
    });

    return Effect.gen(function* () {
      const scheduled = yield* sweep;

      expect(recorded).toHaveLength(1);
      expect(recorded[0]?.authorization).toBe(`Bearer ${API_KEY}`);
      expect(searchParam(recorded[0], "updated_after")).toBe("2026-09-17T09:30:00.000Z");
      expect(scheduled).toStrictEqual([]);
      expect(updates).toStrictEqual([]);
    }).pipe(Effect.provide(layer), Effect.provideService(FetchHttpClient.Fetch, fetch));
  });

  it.effect("polls nothing while memory or the extras are turned off", () => {
    const { fetch, layer, recorded, updates } = harness({
      reply: () => notesPage([note("not_1", "2026-09-17T11:55:00.000Z")], null),
      rows: [integration("integration-polled", POLLED_ORGANIZATION_ID, API_KEY, null)],
    });

    return Effect.gen(function* () {
      flags.extras = false;

      expect(yield* sweep).toStrictEqual([]);
      expect(recorded).toStrictEqual([]);
      expect(updates).toStrictEqual([]);
    }).pipe(Effect.provide(layer), Effect.provideService(FetchHttpClient.Fetch, fetch));
  });

  it.effect(
    "keeps sweeping after one workspace key is rejected and marks it for reconnection",
    () => {
      const { captures, fetch, layer, logs, recorded, stamps, updates } = harness({
        reply: (request) =>
          request.authorization === `Bearer ${API_KEY}`
            ? new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 })
            : notesPage([note("not_9", "2026-09-17T11:57:00.000Z")], null),
        rows: [
          integration("integration-rejected", POLLED_ORGANIZATION_ID, API_KEY, null),
          integration("integration-other", OTHER_ORGANIZATION_ID, OTHER_API_KEY, null),
        ],
      });

      return Effect.gen(function* () {
        const scheduled = yield* sweep;

        expect(recorded).toHaveLength(2);
        expect(pointersOf(scheduled)).toStrictEqual([
          {
            event: pointer("not_9", "2026-09-17T11:57:00.000Z"),
            organizationId: OTHER_ORGANIZATION_ID,
          },
        ]);
        expect(updates.map(({ where }) => where.id)).toStrictEqual(["integration-other"]);

        const warnings = logs.filter(({ level }) => level === "WARN");

        expect(warnings).toHaveLength(1);
        expect(JSON.stringify(warnings)).toContain("integration-rejected");
        expect(JSON.stringify(warnings)).toContain(POLLED_ORGANIZATION_ID);
        expect(JSON.stringify(logs)).not.toContain(API_KEY);
        expect(stamps).toMatchObject([
          { where: { organizationId: POLLED_ORGANIZATION_ID, provider: "Granola" } },
        ]);
        expect(captures).toStrictEqual([
          {
            event: "connection_refresh_failed",
            properties: {
              toolkit_slug: "granola",
              scope: "workspace",
              reason: "reauthentication_required",
            },
          },
        ]);
      }).pipe(Effect.provide(layer), Effect.provideService(FetchHttpClient.Fetch, fetch));
    },
  );

  it.effect("leaves a workspace that needs reconnecting alone until it reconnects", () => {
    const { fetch, layer, recorded, stamps } = harness({
      reply: () => notesPage([note("not_1", "2026-09-17T11:55:00.000Z")], null),
      rows: [
        {
          ...integration("integration-refused", POLLED_ORGANIZATION_ID, API_KEY, null),
          refreshFailedAt: new Date("2026-09-17T10:00:00.000Z"),
        },
      ],
    });

    return Effect.gen(function* () {
      expect(yield* sweep).toStrictEqual([]);
      expect(yield* sweep).toStrictEqual([]);
      expect(recorded).toStrictEqual([]);
      expect(stamps).toStrictEqual([]);
    }).pipe(Effect.provide(layer), Effect.provideService(FetchHttpClient.Fetch, fetch));
  });

  it.effect("keeps polling a workspace whose read failed for a transient reason", () => {
    const { captures, fetch, layer, recorded, stamps } = harness({
      reply: () => new Response(JSON.stringify({ error: "unavailable" }), { status: 503 }),
      rows: [integration("integration-polled", POLLED_ORGANIZATION_ID, API_KEY, null)],
    });

    return Effect.gen(function* () {
      yield* sweep;
      yield* sweep;

      expect(recorded).toHaveLength(2);
      expect(stamps).toStrictEqual([]);
      expect(captures).toStrictEqual([]);
    }).pipe(Effect.provide(layer), Effect.provideService(FetchHttpClient.Fetch, fetch));
  });

  it.effect("stops following the cursor after five pages", () => {
    const { fetch, layer, recorded } = harness({
      reply: () =>
        notesPage([note(`not_${recorded.length}`, "2026-09-17T11:55:00.000Z")], "cur_next"),
      rows: [integration("integration-polled", POLLED_ORGANIZATION_ID, API_KEY, null)],
    });

    return Effect.gen(function* () {
      const scheduled = yield* sweep;

      expect(recorded).toHaveLength(5);
      expect(scheduled).toHaveLength(5);
    }).pipe(Effect.provide(layer), Effect.provideService(FetchHttpClient.Fetch, fetch));
  });
});
