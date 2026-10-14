import type { PrismaClient } from "@reintersect/database/generatedClient";
import type { SeedProfile } from "./profile";
import { PrismaClientService, PrismaService } from "@reintersect/database/effect";
import { Clock, Duration, Effect } from "effect";
import { defaultProfile } from "./profile";
import { buildWorkspace } from "./workspace";
import { writeWorkspace } from "./write";

export {
  DEFAULT_LOADTEST_OPTIONS,
  LOADTEST_ORG_ID,
  LOADTEST_ORG_SLUG,
  type LoadtestOptions,
  loadtestProfile,
} from "./loadtestProfile";

export const realisticGateClosed = (env: NodeJS.ProcessEnv) =>
  env.SEED_REALISTIC === "0" || Boolean(env.CI) || Boolean(env.IN_PLAYWRIGHT);

export const seedProfileWorkspace = Effect.fn("seed.realistic")(function* (profile: SeedProfile) {
  const nowMs = yield* Clock.currentTimeMillis;

  const [built, rows] = yield* Effect.timed(Effect.sync(() => buildWorkspace(profile, nowMs)));
  const [written] = yield* Effect.timed(writeWorkspace(rows));

  yield* Effect.logInfo("Seeded the realistic workspace").pipe(
    Effect.annotateLogs({
      circles: rows.teams.length,
      messages: rows.comments.length,
      conversations: rows.cards.length,
      decisions: rows.decisions.length,
      calls: rows.calls.length,
      directMessages: rows.directMessages.length,
      agentChats: rows.agentChats.length,
      buildMs: Duration.toMillis(built),
      writeMs: Duration.toMillis(written),
    }),
  );
});

export const seedRealisticWorkspace = (db: PrismaClient, env: NodeJS.ProcessEnv = process.env) =>
  realisticGateClosed(env)
    ? Promise.resolve()
    : seedProfileWorkspace(defaultProfile()).pipe(
        Effect.provide(PrismaService.Default),
        Effect.provideService(PrismaClientService, db),
        Effect.runPromise,
      );
