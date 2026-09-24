import type { BackfillScope } from "#backfills/cli";
import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Clock, Console, Effect, Layer, Option } from "effect";
import { enqueueWorkspaceBackfill, organizationSlug, runBackfillCli } from "#backfills/cli";
import { BackgroundJobs } from "#exports/services/backgroundJobs";

const USAGE =
  "Usage: pnpm db:backfill:provenance-resources -- --org=<workspace-slug> | --all --apply";

const enqueueBackfill = Effect.fn("provenanceResourcesBackfill.enqueue")(function* (
  scope: BackfillScope,
) {
  const schedule = yield* BackgroundJobs;

  const queuedAt = yield* Clock.currentTimeMillis;

  return yield* enqueueWorkspaceBackfill({
    ...scope,
    verb: "link",
    enqueue: ({ id, name }) =>
      schedule("backfill-provenance-resources", {
        payload: { organizationId: id },
        idempotencyKey: `backfill-provenance-resources-${id}-${queuedAt}`,
        attempts: 3,
        backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
      }).pipe(Effect.zipRight(Console.log(`Queued the provenance resource backfill for ${name}`))),
  });
});

const BackfillLive = Layer.mergeAll(
  PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
  BackgroundJobs.Default,
);

runBackfillCli(USAGE, BackfillLive, (args) => {
  const slug = organizationSlug(args);

  if (Option.isNone(slug) && !args.includes("--all")) return Console.log(USAGE);

  return enqueueBackfill({ apply: args.includes("--apply"), slug });
});
