import { BunRuntime } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import { LivePrismaLayer } from "@reintersect/effect/services";
import { Console, Effect, Layer, Option, Schema } from "effect";
import { organizationSlug } from "#backfills/cli";
import { backfillMemorySubjects } from "#backfills/memorySubjects";

const USAGE = "Usage: pnpm db:backfill:memory-subjects -- --org=<workspace-slug> [--apply]";

const ArgumentsSchema = Schema.Array(Schema.String.pipe(Schema.pattern(/^(--apply|--org=\S+)$/u)));

const BackfillLive = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));

Schema.decodeUnknown(ArgumentsSchema)(process.argv.slice(2)).pipe(
  Effect.flatMap((args) =>
    Option.match(organizationSlug(args), {
      onNone: () => Console.log(USAGE),
      onSome: (slug) =>
        backfillMemorySubjects({ apply: args.includes("--apply"), slug }).pipe(Effect.asVoid),
    }),
  ),
  Effect.catchTag("ParseError", () => Console.log(USAGE)),
  Effect.provide(BackfillLive),
  Effect.scoped,
  BunRuntime.runMain,
);
