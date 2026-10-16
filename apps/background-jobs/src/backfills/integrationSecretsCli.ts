import { BunRuntime } from "@effect/platform-bun";
import { PrismaService } from "@reintersect/database";
import { AppSecretsEncryption, LivePrismaLayer } from "@reintersect/effect/services";
import { Console, Effect, Layer, Schema } from "effect";
import { backfillIntegrationSecrets } from "#backfills/integrationSecrets";

const USAGE = "Usage: bun run src/backfills/integrationSecretsCli.ts [--apply]";

const BackfillLive = Layer.mergeAll(
  PrismaService.Default.pipe(Layer.provide(LivePrismaLayer)),
  AppSecretsEncryption.Default,
);

Schema.decodeUnknown(Schema.Array(Schema.Literal("--apply")))(process.argv.slice(2)).pipe(
  Effect.flatMap((args) => backfillIntegrationSecrets({ apply: args.includes("--apply") })),
  Effect.tap((result) => Effect.logInfo("Integration secret backfill complete", result)),
  Effect.catchTag("ParseError", () => Console.log(USAGE)),
  Effect.provide(BackfillLive),
  Effect.scoped,
  BunRuntime.runMain,
);
