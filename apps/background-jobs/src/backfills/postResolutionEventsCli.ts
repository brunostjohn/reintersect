import { BunRuntime } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Effect, Layer, Schema } from "effect";
import { backfillPostResolutionEvents } from "#backfills/postResolutionEvents";

const args = process.argv.slice(2);

Schema.decodeUnknown(Schema.Array(Schema.Literal("--apply")))(args).pipe(
  Effect.flatMap((options) => backfillPostResolutionEvents({ apply: options.includes("--apply") })),
  Effect.tap((result) => Effect.logInfo("Post resolution event backfill complete", result)),
  Effect.provide(PrismaService.Default.pipe(Layer.provide(LivePrismaLayer))),
  Effect.scoped,
  BunRuntime.runMain,
);
