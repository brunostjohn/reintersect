import type { EnqueueAppLifecycleOptions } from "@reintersect/effect/services";
import {
  ReintersectAppOpenEventTypeSchema,
  ReintersectAppOpenScopeSchema,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import {
  appAccessCategories,
  enqueueAppLifecycleDelivery,
  storedAppAccessGrants,
  widenedAppAccess,
} from "@reintersect/effect/services";
import { Array, Effect, Option, Schema } from "effect";

const RECONSENT_EVENT = "app.reconsentRequired";

const ReconsentManifestSchema = Schema.Struct({
  scopes: Schema.Array(ReintersectAppOpenScopeSchema),
  egressHosts: Schema.Array(Schema.String),
  events: Schema.Array(ReintersectAppOpenEventTypeSchema),
});

interface EnqueueReconsentRequiredOptions {
  readonly installIds: ReadonlyArray<string>;
  readonly versionId: string;
}

export const enqueueReconsentRequired = Effect.fn("appEvents.enqueueReconsentRequired")(function* ({
  installIds,
  versionId,
}: EnqueueReconsentRequiredOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(installIds)) return;

  const pending = yield* db.appVersion.findUnique({
    where: { id: versionId },
    select: { number: true, manifest: true },
  });

  if (pending === null) return;

  const installs = yield* db.appInstall.findMany({
    where: { id: { in: [...installIds] } },
    select: { id: true, version: { select: { number: true, manifest: true } } },
  });
  const requested = Schema.decodeUnknownOption(ReconsentManifestSchema)(pending.manifest);
  const events = Array.filterMap(installs, ({ id, version }) =>
    Option.all({
      current: Schema.decodeUnknownOption(ReconsentManifestSchema)(version.manifest),
      next: requested,
    }).pipe(
      Option.filter(({ current }) => Array.contains(current.events, RECONSENT_EVENT)),
      Option.map(
        ({ current, next }): EnqueueAppLifecycleOptions => ({
          installId: id,
          event: {
            type: RECONSENT_EVENT,
            data: {
              currentVersion: version.number,
              pendingVersion: pending.number,
              addedScopes: Array.difference(next.scopes, current.scopes),
              addedHosts: Array.difference(next.egressHosts, current.egressHosts),
              addedEvents: Array.difference(next.events, current.events),
              widened: appAccessCategories(
                widenedAppAccess(
                  storedAppAccessGrants(version.manifest),
                  storedAppAccessGrants(pending.manifest),
                ),
              ),
            },
          },
        }),
      ),
    ),
  );

  yield* Effect.forEach(events, enqueueAppLifecycleDelivery, { discard: true }).pipe(
    Effect.catchTag("AppDeliveryInstallUnavailableError", Effect.die),
  );
});
