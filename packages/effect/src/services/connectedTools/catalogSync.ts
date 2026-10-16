import type { ConnectorCatalogFetchError } from "./catalogErrors";
import { Array, Duration, Effect, Either, Option, pipe, Record } from "effect";
import { RedisClientService } from "#services/redis";
import { type CatalogTool, ConnectorCatalogComposio } from "./catalogComposio";
import { composioToolDocument } from "./catalogDocuments";
import {
  deleteConnectorToolDocuments,
  deleteConnectorToolDocumentsWhere,
  facetCounts,
  listConnectorToolDocuments,
  quoted,
  upsertConnectorToolDocuments,
} from "./catalogIndex";
import { planToolkitSync } from "./catalogPlan";
import { WEB_SEARCH_TOOLKIT } from "./searchIntent";

const SYNC_STATE_TTL = Duration.days(3);

const TOOLKIT_SYNC_CONCURRENCY = 2;

const COMPOSIO_FILTER = `source = "composio"`;

const toolkitFilter = (toolkit: string) => `${COMPOSIO_FILTER} AND toolkit = ${quoted(toolkit)}`;

export const suspectDropKey = (toolkit: string) =>
  `reintersect::connected-tools::catalog::suspect-drop::${toolkit}`;

export const missingToolkitKey = (toolkit: string) =>
  `reintersect::connected-tools::catalog::missing-toolkit::${toolkit}`;

interface CatalogPage<A> {
  readonly items: ReadonlyArray<A>;
  readonly next_cursor?: string | null | undefined;
}

const collectPages = <A>(
  fetchPage: (
    cursor: Option.Option<string>,
  ) => Effect.Effect<CatalogPage<A>, ConnectorCatalogFetchError>,
) => {
  const page = (
    cursor: Option.Option<string>,
  ): Effect.Effect<ReadonlyArray<A>, ConnectorCatalogFetchError> =>
    Effect.flatMap(fetchPage(cursor), (response) =>
      Option.match(Option.fromNullable(response.next_cursor), {
        onNone: () => Effect.succeed(response.items),
        onSome: (next) =>
          Effect.map(page(Option.some(next)), (rest) => [...response.items, ...rest]),
      }),
    );

  return page(Option.none());
};

export const discoverCatalogToolkits = Effect.gen(function* () {
  const composio = yield* ConnectorCatalogComposio;

  const [authConfigs, projectToolkits] = yield* Effect.all(
    [collectPages(composio.listAuthConfigsPage), collectPages(composio.listProjectToolkitsPage)],
    { concurrency: 2 },
  );

  return pipe(
    [
      ...Array.filterMap(authConfigs, (config) =>
        config.status === "ENABLED" ? Option.some(config.toolkit.slug) : Option.none(),
      ),
      ...Array.map(projectToolkits, (toolkit) => toolkit.slug),
      WEB_SEARCH_TOOLKIT,
    ],
    Array.map((toolkit) => toolkit.toLowerCase()),
    Array.dedupe,
  );
}).pipe(Effect.withSpan("connectedTools.sync.discover"));

const fetchToolkitTools = Effect.fn("connectedTools.sync.fetchToolkit")(function* (
  toolkit: string,
) {
  const composio = yield* ConnectorCatalogComposio;

  return yield* collectPages<CatalogTool>((cursor) => composio.listToolsPage({ toolkit, cursor }));
});

const readMarker = Effect.fn("connectedTools.sync.readMarker")(function* (key: string) {
  const redis = yield* RedisClientService;

  const value = yield* redis.get(key).pipe(Effect.orElseSucceed(() => null));

  return Option.fromNullable(value);
});

interface WriteMarkerOptions {
  readonly key: string;
  readonly value: string;
}

const writeMarker = Effect.fn("connectedTools.sync.writeMarker")(function* ({
  key,
  value,
}: WriteMarkerOptions) {
  const redis = yield* RedisClientService;

  yield* redis
    .set(key, value, { expire: SYNC_STATE_TTL })
    .pipe(
      Effect.catchAll((cause) => Effect.logWarning("Could not save catalog sync state", { cause })),
    );
});

const clearMarker = Effect.fn("connectedTools.sync.clearMarker")(function* (key: string) {
  const redis = yield* RedisClientService;

  yield* redis
    .delete(key)
    .pipe(
      Effect.catchAll((cause) => Effect.logDebug("Could not clear catalog sync state", { cause })),
    );
});

interface ApplyToolkitOptions {
  readonly toolkit: string;
  readonly tools: ReadonlyArray<CatalogTool>;
}

const applyToolkit = Effect.fn("connectedTools.sync.applyToolkit")(function* ({
  toolkit,
  tools,
}: ApplyToolkitOptions) {
  const existing = yield* listConnectorToolDocuments(toolkitFilter(toolkit));
  const previousDrop = yield* readMarker(suspectDropKey(toolkit));
  const plan = planToolkitSync({
    fetched: Array.map(tools, composioToolDocument),
    existing,
    previousDrop,
  });

  yield* upsertConnectorToolDocuments(plan.upserts);
  yield* Effect.when(deleteConnectorToolDocuments(plan.deletions), () => plan.deletions.length > 0);
  yield* Option.match(plan.guard, {
    onNone: () => clearMarker(suspectDropKey(toolkit)),
    onSome: (guard) =>
      Effect.if(guard.confirmed, {
        onTrue: () => clearMarker(suspectDropKey(toolkit)),
        onFalse: () =>
          Effect.logWarning("Kept a toolkit's tools until the next sync confirms the drop", {
            toolkit,
            reason: guard.reason,
            indexed: existing.length,
            fetched: tools.length,
            dropping: plan.removable.length,
          }).pipe(
            Effect.zipRight(
              writeMarker({ key: suspectDropKey(toolkit), value: guard.fingerprint }),
            ),
          ),
      }),
  });

  return {
    toolkit,
    status: Option.match(plan.guard, {
      onNone: () => "synced" as const,
      onSome: ({ confirmed }) => (confirmed ? ("drop-confirmed" as const) : ("guarded" as const)),
    }),
    upserted: plan.upserts.length,
    deleted: plan.deletions.length,
  };
});

export const syncCatalogToolkit = Effect.fn("connectedTools.sync.toolkit")(function* (
  toolkit: string,
) {
  yield* Effect.annotateCurrentSpan("connectedTools.toolkit", toolkit);

  const fetched = yield* Effect.either(fetchToolkitTools(toolkit));

  return yield* Either.match(fetched, {
    onLeft: (error) =>
      Effect.logWarning("Kept a toolkit's tools because its catalog fetch failed", {
        toolkit,
        operation: error.operation,
        status: error.status,
      }).pipe(Effect.as({ toolkit, status: "fetch-failed" as const, upserted: 0, deleted: 0 })),
    onRight: (tools) => applyToolkit({ toolkit, tools }),
  });
});

const reconcileMissingToolkit = Effect.fn("connectedTools.sync.missingToolkit")(function* (
  toolkit: string,
) {
  const seenMissing = yield* readMarker(missingToolkitKey(toolkit));

  return yield* Option.match(seenMissing, {
    onNone: () =>
      Effect.logWarning(
        "A toolkit left the Composio project; removing it once the next sync agrees",
        {
          toolkit,
        },
      ).pipe(
        Effect.zipRight(writeMarker({ key: missingToolkitKey(toolkit), value: "missing" })),
        Effect.as({ toolkit, removed: false }),
      ),
    onSome: () =>
      deleteConnectorToolDocumentsWhere(toolkitFilter(toolkit)).pipe(
        Effect.zipRight(clearMarker(missingToolkitKey(toolkit))),
        Effect.as({ toolkit, removed: true }),
      ),
  });
});

export interface SyncComposioCatalogOptions {
  readonly onlyWhenEmpty: boolean;
}

export const syncComposioToolCatalog = Effect.fn("connectedTools.sync.composio")(function* ({
  onlyWhenEmpty,
}: SyncComposioCatalogOptions) {
  const indexed = yield* facetCounts({ facet: "toolkit", filter: COMPOSIO_FILTER });

  if (onlyWhenEmpty && Record.size(indexed) > 0) return { skipped: true as const };

  const discovered = yield* discoverCatalogToolkits;
  const toolkits = yield* Effect.forEach(discovered, syncCatalogToolkit, {
    concurrency: TOOLKIT_SYNC_CONCURRENCY,
  });

  yield* Effect.forEach(discovered, (toolkit) => clearMarker(missingToolkitKey(toolkit)), {
    discard: true,
  });

  const missing = yield* Effect.forEach(
    Array.filter(Record.keys(indexed), (toolkit) => !Array.contains(discovered, toolkit)),
    reconcileMissingToolkit,
  );

  yield* Effect.annotateCurrentSpan({
    "connectedTools.toolkits": discovered.length,
    "connectedTools.upserted": Array.reduce(toolkits, 0, (sum, result) => sum + result.upserted),
    "connectedTools.deleted": Array.reduce(toolkits, 0, (sum, result) => sum + result.deleted),
  });

  return { skipped: false as const, toolkits, missing };
});
