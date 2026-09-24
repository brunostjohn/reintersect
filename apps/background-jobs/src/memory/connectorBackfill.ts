import type { Prisma } from "@reintersect/database";
import type { ConnectorBackfillCursor } from "#memory/connectorBackfillProviders";
import type { MemoryConversationOwner } from "#memory/types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  FREE_IMPORT_WINDOW_DAYS,
  importWindowForPlan,
  integrationToolkitSlug,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Duration, Effect, Option } from "effect";
import { organizationIsPaid } from "#billing/subscriptions";
import {
  type CoveredImportWindow,
  connectorBackfillCursor,
  connectorBackfillCursorKey,
  readProviderPage,
} from "#memory/connectorBackfillProviders";
import { installingOwner } from "#memory/connectorOwner";
import { ConnectorScheduling } from "#memory/connectorScheduling";
import { memoryExtrasOn } from "#memory/extrasFlag";

const CONNECTOR_BACKFILL_CONTINUATION_DELAY_MS = 60_000;

const CONNECTOR_BACKFILL_JOB = "backfill-connector-memories";
const CONNECTOR_BACKFILL_MAX_ITEMS = 300;
const CONNECTOR_BACKFILL_MAX_PAGES = 5;
const CONNECTOR_BACKFILL_MAX_RUNTIME = Duration.minutes(30);
const CONNECTOR_IMPORT_NOT_CONNECTED = "not_connected";
const CONNECTOR_IMPORT_UNAVAILABLE = "provider_unavailable";
const CONNECTOR_IMPORT_RUNNABLE: ReadonlyArray<string> = ["pending", "running"];

const CONNECTOR_IMPORT_DAY_MS = 24 * 60 * 60 * 1000;

const CONNECTOR_IMPORT_SELECT = {
  createdAt: true,
  cursor: true,
  externalId: true,
  id: true,
  imported: true,
  organizationId: true,
  provider: true,
  sinceAt: true,
  startedAt: true,
  status: true,
  teamId: true,
  total: true,
} as const;

type ConnectorImportRow = Prisma.ConnectorImportGetPayload<{
  select: typeof CONNECTOR_IMPORT_SELECT;
}>;

const CONNECTOR_LINK_SELECT = { externalName: true, historyDays: true } as const;

interface ConnectorLinkRow {
  readonly externalName: string | null;
  readonly historyDays: number | null;
}

const linkSettingsOf = (link: Option.Option<ConnectorLinkRow>) => ({
  externalName: Option.flatMapNullable(link, ({ externalName }) => externalName),
  historyDays: Option.flatMapNullable(link, ({ historyDays }) => historyDays),
});

const linkSettings = Effect.fn("memory.connectorBackfill.linkSettings")(function* (
  row: ConnectorImportRow,
) {
  const db = yield* PrismaService;

  const circle = yield* Option.match(Option.fromNullable(row.teamId), {
    onNone: () => Effect.succeed(Option.none<ConnectorLinkRow>()),
    onSome: (teamId) =>
      db.workspaceIntegrationCircleLink
        .findFirst({
          where: { externalId: row.externalId, provider: row.provider, teamId },
          select: CONNECTOR_LINK_SELECT,
        })
        .pipe(Effect.map(Option.fromNullable)),
  });

  if (Option.isSome(circle)) return linkSettingsOf(circle);

  return yield* db.workspaceIntegrationWorkspaceLink
    .findFirst({
      where: {
        externalId: row.externalId,
        organizationId: row.organizationId,
        provider: row.provider,
      },
      select: CONNECTOR_LINK_SELECT,
    })
    .pipe(Effect.map((link) => linkSettingsOf(Option.fromNullable(link))));
});

const coveredWindowFor = Effect.fn("memory.connectorBackfill.coveredWindow")(function* (
  row: ConnectorImportRow,
) {
  const db = yield* PrismaService;

  const previous = yield* db.connectorImport
    .findFirst({
      where: {
        externalId: row.externalId,
        finishedAt: { not: null },
        id: { not: row.id },
        organizationId: row.organizationId,
        provider: row.provider,
        status: "done",
        teamId: row.teamId,
      },
      orderBy: { finishedAt: "desc" },
      select: { finishedAt: true, sinceAt: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  return Option.flatMap(previous, ({ finishedAt, sinceAt }) =>
    Option.map(
      Option.fromNullable(finishedAt),
      (until): CoveredImportWindow => ({ since: sinceAt, until }),
    ),
  );
});

interface FinishConnectorImportOptions {
  readonly clamped: boolean;
  readonly error: string | null;
  readonly imported: number;
  readonly row: ConnectorImportRow;
  readonly skippedReason?: "not_connected";
  readonly startedAt: Date;
  readonly status: "done" | "failed";
  readonly subject: Option.Option<MemoryConversationOwner>;
  readonly windowDays: number;
}

const finishConnectorImport = Effect.fn("memory.connectorBackfill.finish")(function* ({
  clamped,
  error,
  imported,
  row,
  skippedReason,
  startedAt,
  status,
  subject,
  windowDays,
}: FinishConnectorImportOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.connectorImport.update({
    where: { id: row.id },
    data: { error, finishedAt, status },
  });

  yield* Option.match(subject, {
    onNone: () =>
      Effect.logInfo("Finished a connector import with no installer to attribute it to", {
        importId: row.id,
        organizationId: row.organizationId,
        status,
      }),
    onSome: (found) =>
      analytics.forSubject(found).capture("connector_backfill_completed", {
        $insert_id: `connector-backfill-${row.id}`,
        clamped,
        duration_ms: finishedAt.getTime() - startedAt.getTime(),
        imported,
        provider: integrationToolkitSlug(row.provider),
        skipped_reason: skippedReason,
        total: row.total,
        window_days: windowDays,
      }),
  });
});

export const failConnectorImport = Effect.fn("memory.connectorBackfill.fail")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const finishedAt = new Date(yield* Clock.currentTimeMillis);

  yield* db.connectorImport.updateMany({
    where: { id: importId, status: "running" },
    data: { error: CONNECTOR_IMPORT_UNAVAILABLE, finishedAt, status: "failed" },
  });
});

interface ImportRunState {
  readonly cursor: Option.Option<ConnectorBackfillCursor>;
  readonly imported: number;
  readonly pages: number;
  readonly paging: boolean;
}

interface ImportPageOptions {
  readonly covered: Option.Option<CoveredImportWindow>;
  readonly externalName: Option.Option<string>;
  readonly row: ConnectorImportRow;
  readonly runId: string;
  readonly sinceAt: Date;
  readonly startedAtMs: number;
  readonly state: ImportRunState;
}

const importPage = Effect.fn("memory.connectorBackfill.page")(function* ({
  covered,
  externalName,
  row,
  runId,
  sinceAt,
  startedAtMs,
  state,
}: ImportPageOptions) {
  const db = yield* PrismaService;
  const connectorScheduling = yield* ConnectorScheduling;

  const page = yield* readProviderPage({
    covered,
    cursor: state.cursor,
    externalId: row.externalId,
    externalName,
    organizationId: row.organizationId,
    provider: row.provider,
    sinceAt,
  });

  yield* Effect.forEach(
    page.events,
    (event) =>
      connectorScheduling.scheduleConnectorMemory({ event, organizationId: row.organizationId }),
    { concurrency: 1, discard: true },
  );

  const imported = state.imported + page.events.length;
  const pages = state.pages + 1;

  yield* db.connectorImport.update({
    where: { id: row.id },
    data: {
      imported,
      runId,
      status: "running",
      ...Option.match(page.cursor, {
        onNone: () => ({}),
        onSome: (cursor) => ({ cursor: { ...cursor } }),
      }),
    },
  });

  const now = yield* Clock.currentTimeMillis;
  const capped =
    pages >= CONNECTOR_BACKFILL_MAX_PAGES ||
    imported - row.imported >= CONNECTOR_BACKFILL_MAX_ITEMS ||
    now - startedAtMs >= Duration.toMillis(CONNECTOR_BACKFILL_MAX_RUNTIME);

  return {
    cursor: page.cursor,
    imported,
    pages,
    paging: Option.isSome(page.cursor) && !capped,
  } satisfies ImportRunState;
});

export const runConnectorBackfill = Effect.fn("memory.connectorBackfill.run")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const connectorScheduling = yield* ConnectorScheduling;

  const found = yield* db.connectorImport
    .findUnique({ where: { id: importId }, select: CONNECTOR_IMPORT_SELECT })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(found))
    return yield* Effect.logInfo("Skipped a connector import that no longer exists", { importId });

  const row = found.value;

  if (!Array.contains(CONNECTOR_IMPORT_RUNNABLE, row.status))
    return yield* Effect.logInfo("Skipped a connector import that already finished", {
      importId,
      status: row.status,
    });

  const extrasOn = yield* memoryExtrasOn({
    job: CONNECTOR_BACKFILL_JOB,
    organizationId: row.organizationId,
  });

  if (!extrasOn) return;

  const startedAtMs = yield* Clock.currentTimeMillis;
  const startedAt = row.startedAt ?? new Date(startedAtMs);
  const { active, subject } = yield* installingOwner({
    organizationId: row.organizationId,
    provider: row.provider,
  });
  const paid = yield* organizationIsPaid(row.organizationId);
  const link = yield* linkSettings(row);

  const planCeiling = Math.max(FREE_IMPORT_WINDOW_DAYS, ...importWindowForPlan(paid));
  const requestedDays = Option.getOrElse(link.historyDays, () =>
    Math.round((row.createdAt.getTime() - row.sinceAt.getTime()) / CONNECTOR_IMPORT_DAY_MS),
  );
  const windowDays = Math.min(requestedDays, planCeiling);
  const clamped = windowDays < requestedDays;
  const sinceAt = clamped
    ? new Date(row.createdAt.getTime() - windowDays * CONNECTOR_IMPORT_DAY_MS)
    : row.sinceAt;
  const finishNotConnected = finishConnectorImport({
    clamped,
    error: CONNECTOR_IMPORT_NOT_CONNECTED,
    imported: row.imported,
    row,
    skippedReason: "not_connected",
    startedAt,
    status: "failed",
    subject,
    windowDays,
  });

  if (!active) return yield* finishNotConnected;

  const covered = yield* coveredWindowFor(row);
  const alreadyCovered = Option.exists(
    covered,
    ({ since, until }) =>
      sinceAt.getTime() >= since.getTime() && until.getTime() >= sinceAt.getTime(),
  );

  if (alreadyCovered) {
    yield* Effect.logInfo("Skipped a connector import a wider window already covered", {
      importId,
      organizationId: row.organizationId,
      windowDays,
    });

    return yield* finishConnectorImport({
      clamped,
      error: null,
      imported: row.imported,
      row,
      startedAt,
      status: "done",
      subject,
      windowDays,
    });
  }

  const runId = createId();

  yield* db.connectorImport.update({
    where: { id: importId },
    data: { runId, sinceAt, startedAt, status: "running" },
  });

  const initial: ImportRunState = {
    cursor: connectorBackfillCursor(row.cursor),
    imported: row.imported,
    pages: 0,
    paging: true,
  };
  const paged = yield* Effect.iterate(initial, {
    while: ({ paging }) => paging,
    body: (current) =>
      importPage({
        covered,
        externalName: link.externalName,
        row,
        runId,
        sinceAt,
        startedAtMs,
        state: current,
      }),
  }).pipe(
    Effect.asSome,
    Effect.catchTag("ConnectorNotConnectedError", () => Effect.succeedNone),
  );

  if (Option.isNone(paged)) return yield* finishNotConnected;

  const state = paged.value;

  if (Option.isNone(state.cursor))
    return yield* finishConnectorImport({
      clamped,
      error: null,
      imported: state.imported,
      row,
      startedAt,
      status: "done",
      subject,
      windowDays,
    });

  return yield* connectorScheduling.scheduleConnectorImport({
    cursorKey: connectorBackfillCursorKey(state.cursor),
    delayMs: CONNECTOR_BACKFILL_CONTINUATION_DELAY_MS,
    importId,
  });
});
