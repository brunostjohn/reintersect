import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";
import { backfillMemberActors } from "#backfills/memberActors";

await backfillMemberActors.pipe(
  Effect.tap((result) => Effect.logInfo("Member actor backfill complete", result)),
  Effect.provide(PrismaService.Default.pipe(Layer.provide(LivePrismaLayer))),
  Effect.scoped,
  Effect.runPromise,
);
