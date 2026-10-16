import type { ConnectorMemoryJobEvent } from "@reintersect/effect/schema";
import type { ScheduleConnectorImportOptions } from "#memory/connectorScheduling";
import {
  type HttpBody,
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { MemoryRepositoryAccessAllowAll } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { connectorMemoryDeduplicationId } from "@reintersect/effect/schema";
import { GranolaClient, WorkspaceIntegrations } from "@reintersect/effect/services";
import { AppSecretsEncryptionTestLayer, PosthogTest } from "@reintersect/effect/test";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Array, Effect, Layer } from "effect";
import { failConnectorImport, runConnectorBackfill } from "#memory/connectorBackfill";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { GithubCoding } from "#services/githubCoding";

const LINEAR_TOKEN = "lin_workspace_token";
const LINEAR_TEAM_ID = "team_platform";
const DAY_MS = 24 * 60 * 60 * 1000;
const SINCE = new Date("2026-06-19T00:00:00.000Z");
const COMPLETION_EVENT = "connector_backfill_completed";

const scheduled = {
  events: [] as Array<ConnectorMemoryJobEvent>,
  imports: [] as Array<ScheduleConnectorImportOptions>,
};

const SchedulingStub = Layer.succeed(ConnectorScheduling, {
  scheduleConnectorMemory: ({ event }) =>
    Effect.sync(() => {
      scheduled.events.push(event);
    }),
  scheduleConnectorImport: (options) =>
    Effect.sync(() => {
      scheduled.imports.push(options);
    }),
  scheduleConnectorMemoryRetraction: () => Effect.void,
  scheduleConnectorResourceResolve: () => Effect.void,
  scheduleConnectorResourceSync: () => Effect.void,
  scheduleMemoryConsolidation: () => Effect.void,
  scheduleConnectorWriteBack: () => Effect.void,
  scheduleResourceWriteBack: () => Effect.void,
  scheduleReferenceContext: () => Effect.void,
  scheduleReferenceContextRefresh: () => Effect.void,
});

const IntegrationsStub = Layer.succeed(WorkspaceIntegrations, {
  ensureFreshForOrg: () => Effect.succeed([]),
} as never);

const GithubCodingStub = Layer.succeed(GithubCoding, {} as never);

interface LinearStubOptions {
  readonly pages: ReadonlyArray<unknown>;
  readonly sent: Array<Record<string, unknown>>;
}

const linearStub = ({ pages, sent }: LinearStubOptions) => {
  const http = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      const payload = JSON.parse(
        new TextDecoder().decode((request.body as HttpBody.Uint8Array).body),
      );

      sent.push(payload.variables);

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(pages[Math.min(sent.length - 1, pages.length - 1)]), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        ),
      );
    }),
  );

  return Layer.mergeAll(http, GranolaClient.Default.pipe(Layer.provide(http)));
};

const issueNode = (identifier: string, updatedAt = "2026-09-16T10:00:00.000Z") => ({
  id: `issue-${identifier}`,
  identifier,
  title: `Issue ${identifier}`,
  description: "We settled the retention window at ninety days.",
  url: `https://linear.app/reintersect/issue/${identifier}`,
  createdAt: "2026-09-10T10:00:00.000Z",
  updatedAt,
  creator: { name: "Bruno St John", email: "bruno@reintersect.com" },
  assignee: null,
  team: { id: LINEAR_TEAM_ID, name: "Platform" },
  state: { name: "Done" },
  comments: { nodes: [] },
});

interface IssuesPageOptions {
  readonly endCursor: string | null;
  readonly hasNextPage: boolean;
  readonly nodes: ReadonlyArray<ReturnType<typeof issueNode>>;
}

const issuesPage = ({ endCursor, hasNextPage, nodes }: IssuesPageOptions) => ({
  data: { issues: { nodes, pageInfo: { hasNextPage, endCursor } } },
});

const resetRecorders = Effect.sync(() => {
  scheduled.events.length = 0;
  scheduled.imports.length = 0;
});

const seedLinearIntegration = Effect.fn("test.seedLinearIntegration")(function* (
  status: "Active" | "Revoked",
) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegration.create({
    data: {
      id: "linear-backfill-integration",
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      installedByMemberId: BRUNO_MEMBER_ID,
      status,
      linearProviderSpecifics: {
        create: { accessToken: LINEAR_TOKEN, refreshToken: "lin_refresh" },
      },
    },
  });
});

interface SeedImportOptions {
  readonly cursor?: { readonly _tag: "linear"; readonly after: string };
  readonly finishedAt?: Date;
  readonly sinceAt?: Date;
  readonly status?: "pending" | "done";
}

const seedImport = Effect.fn("test.seedImport")(function* (options: SeedImportOptions = {}) {
  const db = yield* PrismaService;

  const created = yield* db.connectorImport.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      externalId: LINEAR_TEAM_ID,
      sinceAt: options.sinceAt ?? SINCE,
      finishedAt: options.finishedAt,
      runId: "import-run-seed",
      cursor: options.cursor,
      status: options.status ?? "pending",
    },
    select: { id: true },
  });

  return created.id;
});

const seedLinearLink = Effect.fn("test.seedLinearLink")(function* (historyDays: number) {
  const db = yield* PrismaService;

  yield* db.workspaceIntegrationWorkspaceLink.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Linear",
      externalId: LINEAR_TEAM_ID,
      externalName: "Platform",
      historyDays,
    },
  });
});

const finishImportNow = Effect.fn("test.finishImportNow")(function* (importId: string) {
  const db = yield* PrismaService;

  yield* db.connectorImport.update({
    where: { id: importId },
    data: { finishedAt: new Date() },
  });
});

const readImport = Effect.fn("test.readImport")(function* (importId: string) {
  const db = yield* PrismaService;

  return yield* db.connectorImport.findUniqueOrThrow({ where: { id: importId } });
});

const cancelSubscription = Effect.fn("test.cancelSubscription")(function* () {
  const db = yield* PrismaService;

  yield* db.subscription.updateMany({
    where: { referenceId: REINTERSECT_ORG_ID },
    data: { status: "canceled" },
  });
});

const completionEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === COMPLETION_EVENT);
});

const providerLayer = (options: LinearStubOptions) =>
  Layer.mergeAll(
    linearStub(options),
    GithubCodingStub,
    IntegrationsStub,
    MemoryRepositoryAccessAllowAll,
    AppSecretsEncryptionTestLayer,
  );

const testLayer = Layer.mergeAll(createAllDbsLayer({ seed: true }), SchedulingStub);

describe("runConnectorBackfill", () => {
  it.effect(
    "clamps an unpaid workspace to the free window instead of skipping it",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];

        yield* resetRecorders;
        yield* seedLinearIntegration("Active");
        yield* seedLinearLink(365);
        yield* cancelSubscription();

        const importId = yield* seedImport();

        yield* runConnectorBackfill(importId).pipe(
          Effect.provide(
            providerLayer({
              pages: [
                issuesPage({ endCursor: null, hasNextPage: false, nodes: [issueNode("ABC-1")] }),
              ],
              sent,
            }),
          ),
        );

        const row = yield* readImport(importId);
        const completed = yield* completionEvents;
        const freeWindowStart = Date.now() - 31 * DAY_MS;

        expect(sent).toHaveLength(1);
        expect(Date.parse(String(sent[0]?.since))).toBeGreaterThan(freeWindowStart);
        expect(scheduled.events).toHaveLength(1);
        expect(row.status).toBe("done");
        expect(row.imported).toBe(1);
        expect(row.sinceAt.getTime()).toBeGreaterThan(freeWindowStart);
        expect(completed).toHaveLength(1);
        expect(completed[0]?.properties).toMatchObject({
          provider: "linear",
          imported: 1,
          window_days: 30,
          clamped: true,
        });
        expect(completed[0]?.properties?.skipped_reason).toBeUndefined();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "asks the provider nothing when a finished import already covered the window",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];
        const page = issuesPage({
          endCursor: null,
          hasNextPage: false,
          nodes: [issueNode("ABC-1"), issueNode("ABC-2")],
        });

        yield* resetRecorders;
        yield* seedLinearIntegration("Active");
        yield* seedLinearLink(90);

        const first = yield* seedImport();

        yield* runConnectorBackfill(first).pipe(
          Effect.provide(providerLayer({ pages: [page], sent })),
        );

        yield* finishImportNow(first);

        const repeated = yield* seedImport();

        yield* runConnectorBackfill(repeated).pipe(
          Effect.provide(providerLayer({ pages: [page], sent })),
        );

        const row = yield* readImport(repeated);

        expect(yield* readImport(first)).toMatchObject({ status: "done", imported: 2 });
        expect(sent).toHaveLength(1);
        expect(scheduled.events).toHaveLength(2);
        expect(scheduled.imports).toHaveLength(0);
        expect(row.status).toBe("done");
        expect(row.imported).toBe(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "imports only the slice a widened window adds",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];
        const now = Date.now();
        const inside = new Date(now - 10 * DAY_MS).toISOString();
        const outside = new Date(now - 60 * DAY_MS).toISOString();

        yield* resetRecorders;
        yield* seedLinearIntegration("Active");
        yield* seedLinearLink(90);
        yield* seedImport({
          finishedAt: new Date(now),
          sinceAt: new Date(now - 30 * DAY_MS),
          status: "done",
        });

        const widened = yield* seedImport({ sinceAt: new Date(now - 90 * DAY_MS) });

        yield* runConnectorBackfill(widened).pipe(
          Effect.provide(
            providerLayer({
              pages: [
                issuesPage({
                  endCursor: null,
                  hasNextPage: false,
                  nodes: [issueNode("RECENT-1", inside), issueNode("OLD-1", outside)],
                }),
              ],
              sent,
            }),
          ),
        );

        const row = yield* readImport(widened);

        expect(sent).toHaveLength(1);
        expect(scheduled.events).toHaveLength(1);
        expect(scheduled.events[0]?.externalRef).toContain("OLD-1");
        expect(row.status).toBe("done");
        expect(row.imported).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "pages Linear to done, enqueues one deduplicated job per issue and completes once",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];

        yield* resetRecorders;
        yield* seedLinearIntegration("Active");

        const importId = yield* seedImport();
        const provider = providerLayer({
          pages: [
            issuesPage({
              endCursor: "cursor-1",
              hasNextPage: true,
              nodes: [issueNode("ABC-1"), issueNode("ABC-2")],
            }),
            issuesPage({
              endCursor: null,
              hasNextPage: false,
              nodes: [issueNode("ABC-2"), issueNode("ABC-3")],
            }),
          ],
          sent,
        });

        yield* runConnectorBackfill(importId).pipe(Effect.provide(provider));
        yield* runConnectorBackfill(importId).pipe(Effect.provide(provider));

        const row = yield* readImport(importId);
        const completed = yield* completionEvents;
        const deduplicationIds = Array.map(scheduled.events, connectorMemoryDeduplicationId);

        expect(sent).toHaveLength(2);
        expect(sent[0]?.after).toBeUndefined();
        expect(sent[1]?.after).toBe("cursor-1");
        expect(sent[0]?.teamId).toBe(LINEAR_TEAM_ID);
        expect(scheduled.events).toHaveLength(4);
        expect(deduplicationIds[0]).toBe(
          "connector:linear:issue:ABC-1:backfill:2026-09-16T10:00:00.000Z",
        );
        expect(Array.dedupe(deduplicationIds)).toHaveLength(3);
        expect(scheduled.imports).toHaveLength(0);
        expect(row.status).toBe("done");
        expect(row.imported).toBe(4);
        expect(row.error).toBeNull();
        expect(row.finishedAt).not.toBeNull();
        expect(completed).toHaveLength(1);
        expect(completed[0]?.properties?.skipped_reason).toBeUndefined();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "stops at the item cap, keeps the cursor and re-enqueues the import",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];

        yield* resetRecorders;
        yield* seedLinearIntegration("Active");

        const importId = yield* seedImport();

        yield* runConnectorBackfill(importId).pipe(
          Effect.provide(
            providerLayer({
              pages: [
                issuesPage({
                  endCursor: "cursor-1",
                  hasNextPage: true,
                  nodes: Array.makeBy(160, (index) => issueNode(`FST-${index}`)),
                }),
                issuesPage({
                  endCursor: "cursor-2",
                  hasNextPage: true,
                  nodes: Array.makeBy(160, (index) => issueNode(`SND-${index}`)),
                }),
              ],
              sent,
            }),
          ),
        );

        const row = yield* readImport(importId);
        const completed = yield* completionEvents;

        expect(sent).toHaveLength(2);
        expect(scheduled.events).toHaveLength(320);
        expect(row.status).toBe("running");
        expect(row.imported).toBe(320);
        expect(row.cursor).toEqual({ _tag: "linear", after: "cursor-2" });
        expect(row.finishedAt).toBeNull();
        expect(scheduled.imports).toEqual([
          { cursorKey: "linear:cursor-2", delayMs: 60_000, importId },
        ]);
        expect(completed).toHaveLength(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "resumes a stored cursor instead of restarting the window",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];

        yield* resetRecorders;
        yield* seedLinearIntegration("Active");

        const importId = yield* seedImport({ cursor: { _tag: "linear", after: "cursor-9" } });

        yield* runConnectorBackfill(importId).pipe(
          Effect.provide(
            providerLayer({
              pages: [
                issuesPage({ endCursor: null, hasNextPage: false, nodes: [issueNode("ABC-7")] }),
              ],
              sent,
            }),
          ),
        );

        const row = yield* readImport(importId);

        expect(sent).toHaveLength(1);
        expect(sent[0]?.after).toBe("cursor-9");
        expect(row.status).toBe("done");
        expect(row.imported).toBe(1);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "fails an import whose integration is no longer connected",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];

        yield* resetRecorders;
        yield* seedLinearIntegration("Revoked");

        const importId = yield* seedImport();

        yield* runConnectorBackfill(importId).pipe(
          Effect.provide(providerLayer({ pages: [], sent })),
        );

        const row = yield* readImport(importId);
        const completed = yield* completionEvents;

        expect(sent).toHaveLength(0);
        expect(scheduled.events).toHaveLength(0);
        expect(row.status).toBe("failed");
        expect(row.error).toBe("not_connected");
        expect(row.finishedAt).not.toBeNull();
        expect(completed).toHaveLength(1);
        expect(completed[0]?.properties).toMatchObject({ skipped_reason: "not_connected" });
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves an import that already finished alone",
    () =>
      Effect.gen(function* () {
        const sent: Array<Record<string, unknown>> = [];

        yield* resetRecorders;
        yield* seedLinearIntegration("Active");

        const importId = yield* seedImport({ status: "done" });

        yield* runConnectorBackfill(importId).pipe(
          Effect.provide(providerLayer({ pages: [], sent })),
        );

        const completed = yield* completionEvents;

        expect(sent).toHaveLength(0);
        expect(scheduled.events).toHaveLength(0);
        expect(completed).toHaveLength(0);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});

describe("failConnectorImport", () => {
  it.effect(
    "marks a running import failed with a short code when the attempts run out",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const importId = yield* seedImport();

        yield* db.connectorImport.update({
          where: { id: importId },
          data: { status: "running" },
        });
        yield* failConnectorImport(importId);

        const row = yield* readImport(importId);

        expect(row.status).toBe("failed");
        expect(row.error).toBe("provider_unavailable");
        expect(row.finishedAt).not.toBeNull();
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
