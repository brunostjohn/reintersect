import type { ExportFeed, ExportRunResult } from "./types.ts";
import { createUlid } from "@reintersect/database/ulid";
import { Array, Clock, Duration, Effect, Option, Redacted } from "effect";
import { StructuringExportStorage } from "#services/structuringExportStorage";
import { sweepArchive } from "./archive.ts";
import { structuringExportSettings } from "./config.ts";
import { loadFeedContext } from "./context.ts";
import { EXPORT_SETTLE_LAG } from "./limits.ts";
import { workspaceKey } from "./pseudonymise.ts";
import { exportOrganizations } from "./scope.ts";
import { EXPORT_FEEDS } from "./types.ts";
import { exportFeed } from "./write.ts";

const DELETIONS_ONLY: ReadonlyArray<ExportFeed> = ["deletions"];

interface ExportOrganizationOptions {
  readonly organizationId: string;
  readonly optOuts: ReadonlyArray<string>;
  readonly secret: string;
  readonly run: string;
  readonly nowMs: number;
}

const exportOrganization = Effect.fn("circleChat.export.organization")(function* ({
  organizationId,
  optOuts,
  secret,
  run,
  nowMs,
}: ExportOrganizationOptions) {
  const scope = { organizationId, optOuts };
  const context = yield* loadFeedContext({ scope, secret });
  const feeds = Array.contains(optOuts, organizationId) ? DELETIONS_ONLY : EXPORT_FEEDS;
  const target = {
    scope,
    workspace: workspaceKey(secret, organizationId),
    run,
    startedAt: new Date(nowMs).toISOString(),
    settleBefore: new Date(nowMs - Duration.toMillis(EXPORT_SETTLE_LAG)).toISOString(),
  };

  return yield* Effect.forEach(feeds, (feed) =>
    exportFeed({ target: { ...target, feed }, context }),
  );
});

const notConfigured = (missing: "storage" | "hmac_secret") =>
  Effect.logWarning("Structuring export is not configured; skipping the nightly export", {
    missing,
  }).pipe(Effect.as<ExportRunResult>({ _tag: "NotConfigured", missing }));

export const runStructuringExport = Effect.gen(function* () {
  const storage = yield* StructuringExportStorage;
  const settings = yield* structuringExportSettings;

  if (!storage.enabled) return yield* notConfigured("storage");
  if (Option.isNone(settings.hmacSecret)) return yield* notConfigured("hmac_secret");

  const secret = Redacted.value(settings.hmacSecret.value);
  const nowMs = yield* Clock.currentTimeMillis;
  const run = createUlid(nowMs);
  const organizations = yield* exportOrganizations;
  const feeds = yield* Effect.forEach(organizations, (organizationId) =>
    exportOrganization({ organizationId, optOuts: settings.optOuts, secret, run, nowMs }),
  ).pipe(Effect.map(Array.flatten));
  const archived = yield* sweepArchive(nowMs);
  const written = Array.filter(feeds, ({ rows }) => rows > 0);

  yield* Effect.logInfo("Exported structuring training data", {
    run,
    organizations: organizations.length,
    feeds: written.length,
    rows: Array.reduce(written, 0, (total, { rows }) => total + rows),
    archived,
  });

  return { _tag: "Exported", run, feeds, archived } satisfies ExportRunResult;
});
