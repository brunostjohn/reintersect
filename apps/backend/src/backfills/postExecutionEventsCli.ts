import { BunRuntime } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Effect, Layer, Schema } from "effect";
import { backfillPostExecutionEvents } from "#backfills/postExecutionEvents";

Schema.decodeUnknown(Schema.Array(Schema.Literal("--apply")))(process.argv.slice(2)).pipe(
  Effect.flatMap((options) => backfillPostExecutionEvents({ apply: options.includes("--apply") })),
  Effect.tap((result) => Effect.logInfo("Post execution event backfill complete", result)),
  Effect.provide(PrismaService.Default.pipe(Layer.provide(LivePrismaLayer))),
  Effect.scoped,
  BunRuntime.runMain,
);
