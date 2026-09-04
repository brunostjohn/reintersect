import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { backfillPostMentionEvents } from "#backfills/postMentionEvents";

await backfillPostMentionEvents.pipe(
  Effect.tap((result) => Effect.logInfo("Post mention event backfill complete", result)),
  Effect.provide(PrismaService.Default.pipe(Layer.provide(LivePrismaLayer))),
  Effect.scoped,
  Effect.runPromise,
);
