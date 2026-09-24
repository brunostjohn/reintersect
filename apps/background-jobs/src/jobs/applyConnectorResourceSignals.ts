import type { Prisma } from "@reintersect/database";
import type { ConnectorProvider } from "@reintersect/effect/schema";
import type { ConnectorResourceSignal } from "@reintersect/effect/services";
import { PrismaService } from "@reintersect/database";
import { integrationProviderOfTarget } from "@reintersect/effect/schema";
import {
  connectorResourcePrefixMatches,
  connectorResourceRewritePrefix,
} from "@reintersect/effect/services";
import { Array, Clock, Effect, HashSet, Match, Option } from "effect";
import { createJob } from "#lib/jobs/index";
import { retractConnectorResourceMemories } from "#memory/connectorResources";
import {
  ConnectorResourceSignalsPayloadSchema,
  ConnectorScheduling,
} from "#memory/connectorScheduling";

const APPLY_CONNECTOR_RESOURCE_SIGNALS_JOB = "apply-connector-resource-signals";

const APPLY_CONNECTOR_RESOURCE_SIGNALS_CONCURRENCY = 4;

export const CONNECTOR_RESOURCE_SIGNAL_ROW_CAP = 500;

const SCHEDULE_CONCURRENCY = 4;

interface SignalScope {
  readonly organizationId: string;
}

interface RefreshRefsOptions extends SignalScope {
  readonly externalRefs: ReadonlyArray<string>;
}

const scheduleRefreshes = Effect.fn("memory.connectorSignals.scheduleRefreshes")(function* ({
  externalRefs,
  organizationId,
}: RefreshRefsOptions) {
  const scheduling = yield* ConnectorScheduling;

  yield* Effect.forEach(
    Array.dedupe(externalRefs),
    (externalRef) =>
      scheduling.scheduleConnectorResourceSync({ externalRef, organizationId, reason: "webhook" }),
    { concurrency: SCHEDULE_CONCURRENCY, discard: true },
  );
});

interface LookupOptions extends SignalScope {
  readonly scope: string;
  readonly where: Prisma.ConnectorResourceWhereInput;
}

const cappedRows = Effect.fn("memory.connectorSignals.capped")(function* <A>(
  rows: ReadonlyArray<A>,
  { organizationId, scope }: Pick<LookupOptions, "organizationId" | "scope">,
) {
  if (rows.length > CONNECTOR_RESOURCE_SIGNAL_ROW_CAP) {
    yield* Effect.logWarning("Capped the rows one connector resource signal reads", {
      cap: CONNECTOR_RESOURCE_SIGNAL_ROW_CAP,
      organizationId,
      scope,
    });
  }

  return Array.take(rows, CONNECTOR_RESOURCE_SIGNAL_ROW_CAP);
});

const lookupRefs = Effect.fn("memory.connectorSignals.lookupRefs")(function* ({
  organizationId,
  scope,
  where,
}: LookupOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.connectorResource.findMany({
    where: { organizationId, ...where },
    select: { externalRef: true },
    orderBy: { externalRef: "asc" },
    take: CONNECTOR_RESOURCE_SIGNAL_ROW_CAP + 1,
  });
  const capped = yield* cappedRows(rows, { organizationId, scope });

  return Array.map(capped, ({ externalRef }) => externalRef);
});

interface TombstoneOptions extends SignalScope {
  readonly externalRefs: ReadonlyArray<string>;
  readonly scope: string;
}

const tombstoneRefs = Effect.fn("memory.connectorSignals.tombstone")(function* ({
  externalRefs,
  organizationId,
  scope,
}: TombstoneOptions) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(externalRefs)) {
    return yield* Effect.logInfo("Tombstoned nothing a connector webhook removed", {
      organizationId,
      outcome: "no_rows",
      scope,
    });
  }

  yield* Effect.forEach(
    externalRefs,
    (externalRef) => retractConnectorResourceMemories({ externalRef, organizationId }),
    { concurrency: SCHEDULE_CONCURRENCY, discard: true },
  );

  const now = new Date(yield* Clock.currentTimeMillis);
  const { count } = yield* db.connectorResource.updateMany({
    where: { organizationId, externalRef: { in: [...externalRefs] }, goneAt: null },
    data: { goneAt: now },
  });

  yield* Effect.logInfo("Tombstoned the connector records a webhook removed", {
    named: externalRefs.length,
    organizationId,
    outcome: "tombstoned",
    removed: count,
    scope,
  });
});

interface PrefixRowsOptions extends SignalScope {
  readonly provider: ConnectorProvider;
  readonly refPrefix: string;
  readonly scope: string;
  readonly urlPrefix: string;
}

const prefixRows = Effect.fn("memory.connectorSignals.prefixRows")(function* ({
  organizationId,
  provider,
  refPrefix,
  scope,
  urlPrefix,
}: PrefixRowsOptions) {
  const db = yield* PrismaService;

  const rows = yield* db.connectorResource.findMany({
    where: {
      organizationId,
      provider: integrationProviderOfTarget(provider),
      OR: [{ externalRef: { startsWith: refPrefix } }, { url: { startsWith: urlPrefix } }],
    },
    select: { externalRef: true, url: true },
    orderBy: { externalRef: "asc" },
    take: CONNECTOR_RESOURCE_SIGNAL_ROW_CAP + 1,
  });
  const capped = yield* cappedRows(rows, { organizationId, scope });

  return Array.filter(
    capped,
    ({ externalRef, url }) =>
      connectorResourcePrefixMatches(externalRef, refPrefix) ||
      connectorResourcePrefixMatches(url, urlPrefix),
  );
});

interface RenameOptions extends SignalScope {
  readonly signal: Extract<ConnectorResourceSignal, { _tag: "rename" }>;
}

interface RenameMove {
  readonly externalRef: string;
  readonly nextRef: string;
  readonly nextUrl: string;
}

const renameMoves = (
  rows: ReadonlyArray<{ readonly externalRef: string; readonly url: string }>,
  signal: RenameOptions["signal"],
) =>
  Array.filterMap(rows, ({ externalRef, url }) => {
    const nextRef = connectorResourceRewritePrefix({
      from: signal.fromRefPrefix,
      to: signal.toRefPrefix,
      value: externalRef,
    });
    const nextUrl = connectorResourceRewritePrefix({
      from: signal.fromUrlPrefix,
      to: signal.toUrlPrefix,
      value: url,
    });

    return nextRef === externalRef && nextUrl === url
      ? Option.none<RenameMove>()
      : Option.some<RenameMove>({ externalRef, nextRef, nextUrl });
  });

const applyRename = Effect.fn("memory.connectorSignals.rename")(function* ({
  organizationId,
  signal,
}: RenameOptions) {
  const db = yield* PrismaService;

  const rows = yield* prefixRows({
    organizationId,
    provider: signal.provider,
    refPrefix: signal.fromRefPrefix,
    scope: "rename",
    urlPrefix: signal.fromUrlPrefix,
  });
  const moves = renameMoves(rows, signal);

  if (Array.isEmptyReadonlyArray(moves)) return;

  const taken = yield* db.connectorResource.findMany({
    where: {
      organizationId,
      externalRef: { in: Array.map(moves, ({ nextRef }) => nextRef) },
    },
    select: { externalRef: true },
  });
  const collided = HashSet.fromIterable(Array.map(taken, ({ externalRef }) => externalRef));
  const blocked = Array.filter(
    moves,
    ({ externalRef, nextRef }) => nextRef !== externalRef && HashSet.has(collided, nextRef),
  );
  const renamed = Array.filter(
    moves,
    ({ externalRef, nextRef }) => nextRef === externalRef || !HashSet.has(collided, nextRef),
  );
  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* Effect.forEach(
        renamed,
        ({ externalRef, nextRef, nextUrl }) =>
          db.connectorResource
            .updateMany({
              where: { organizationId, externalRef },
              data: { externalRef: nextRef, url: nextUrl },
            })
            .pipe(
              Effect.andThen(
                db.agentMemoryProvenance.updateMany({
                  where: { externalRef, memory: { organizationId } },
                  data: { externalRef: nextRef },
                }),
              ),
            ),
        { concurrency: 1, discard: true },
      );

      if (Array.isEmptyReadonlyArray(blocked)) return;

      yield* db.connectorResource.updateMany({
        where: {
          organizationId,
          externalRef: { in: Array.map(blocked, ({ externalRef }) => externalRef) },
          goneAt: null,
        },
        data: { goneAt: now },
      });
    }),
  );

  yield* Effect.logInfo("Rewrote the connector records a provider renamed", {
    from: signal.fromRefPrefix,
    organizationId,
    renamed: renamed.length,
    to: signal.toRefPrefix,
    tombstoned: blocked.length,
  });
  yield* scheduleRefreshes({
    externalRefs: Array.map(renamed, ({ nextRef }) => nextRef),
    organizationId,
  });
});

interface ApplySignalOptions extends SignalScope {
  readonly signal: ConnectorResourceSignal;
}

const applySignal = ({ organizationId, signal }: ApplySignalOptions) => {
  const refreshWhere = (scope: string, where: Prisma.ConnectorResourceWhereInput) =>
    lookupRefs({ organizationId, scope, where }).pipe(
      Effect.flatMap((externalRefs) => scheduleRefreshes({ externalRefs, organizationId })),
    );

  return Match.value(signal).pipe(
    Match.tag("refresh", ({ externalRef }) => refreshWhere("refresh", { externalRef })),
    Match.tag("refreshByHeadSha", ({ headSha, repositoryFullName }) =>
      refreshWhere("refreshByHeadSha", {
        provider: "Github",
        externalRef: { startsWith: `github:pr:${repositoryFullName}#` },
        details: { path: ["headSha"], equals: headSha },
      }),
    ),
    Match.tag("refreshByLinearLabel", ({ labelId }) =>
      refreshWhere("refreshByLinearLabel", {
        provider: "Linear",
        details: { path: ["issueLabels"], array_contains: [{ id: labelId }] },
      }),
    ),
    Match.tag("refreshByLinearProject", ({ projectId }) =>
      refreshWhere("refreshByLinearProject", {
        provider: "Linear",
        details: { path: ["projectId"], equals: projectId },
      }),
    ),
    Match.tag("refreshByLinearCycle", ({ cycleId }) =>
      refreshWhere("refreshByLinearCycle", {
        provider: "Linear",
        OR: [
          { details: { path: ["cycleId"], equals: cycleId } },
          { details: { path: ["cycle", "id"], equals: cycleId } },
        ],
      }),
    ),
    Match.tag("tombstone", ({ externalRef }) =>
      lookupRefs({ organizationId, scope: "tombstone", where: { externalRef } }).pipe(
        Effect.flatMap((externalRefs) =>
          tombstoneRefs({ externalRefs, organizationId, scope: "tombstone" }),
        ),
      ),
    ),
    Match.tag("tombstonePrefix", ({ provider, refPrefix, urlPrefix }) =>
      prefixRows({ organizationId, provider, refPrefix, scope: "tombstonePrefix", urlPrefix }).pipe(
        Effect.flatMap((rows) =>
          tombstoneRefs({
            externalRefs: Array.map(rows, ({ externalRef }) => externalRef),
            organizationId,
            scope: "tombstonePrefix",
          }),
        ),
      ),
    ),
    Match.tag("rename", (renameSignal) => applyRename({ organizationId, signal: renameSignal })),
    Match.exhaustive,
  );
};

export const ApplyConnectorResourceSignals = createJob({
  id: APPLY_CONNECTOR_RESOURCE_SIGNALS_JOB,
  payload: ConnectorResourceSignalsPayloadSchema,
  concurrency: APPLY_CONNECTOR_RESOURCE_SIGNALS_CONCURRENCY,
  run: Effect.fn("jobs.applyConnectorResourceSignals")(function* ({
    organizationId,
    provider,
    signals,
  }) {
    yield* Effect.annotateCurrentSpan({
      organizationId,
      provider,
      "connector.signals": signals.length,
    });

    yield* Effect.forEach(signals, (signal) => applySignal({ organizationId, signal }), {
      concurrency: 1,
      discard: true,
    });

    yield* Effect.logInfo("Applied the connector resource signals one delivery named", {
      organizationId,
      provider,
      signals: signals.length,
    });
  }),
});
