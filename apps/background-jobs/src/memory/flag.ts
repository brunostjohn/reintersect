import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { PosthogService } from "@reintersect/effect/services";
import { Config, Effect, Option } from "effect";

export const AGENT_MEMORY_FLAG = "agent-memory";

const inPlaywright = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false), Effect.orDie);

export interface MemoryEnabledOptions {
  readonly organizationId: string;
  readonly userId?: string;
}

const evaluateMemoryFlag = Effect.fn("memory.flag.evaluate")(function* ({
  organizationId,
  userId,
}: MemoryEnabledOptions) {
  const db = yield* PrismaService;
  const posthog = yield* PosthogService;

  const acting = yield* Option.match(Option.fromNullable(userId), {
    onSome: (id) => Effect.succeed(Option.some(id)),
    onNone: () =>
      db.member
        .findFirst({
          where: { organizationId, role: "owner", deactivated: false },
          orderBy: { createdAt: "asc" },
          select: { userId: true },
        })
        .pipe(Effect.map(Option.fromNullable), Effect.map(Option.map((owner) => owner.userId))),
  });

  if (Option.isNone(acting)) return false;

  const distinctId = acting.value;
  const person = yield* db.user
    .findUnique({ where: { id: distinctId }, select: { email: true } })
    .pipe(Effect.map(Option.fromNullable));

  return yield* posthog.isFeatureEnabled(AGENT_MEMORY_FLAG, {
    distinctId,
    groups: { organization: organizationId },
    personProperties: Option.match(person, {
      onNone: () => ({}),
      onSome: ({ email }) => ({ email }),
    }),
  });
});

export const memoryEnabled = Effect.fn("memory.flag")(function* (options: MemoryEnabledOptions) {
  if (yield* inPlaywright) return false;

  return yield* Effect.if(dev, {
    onTrue: () => Effect.succeed(true),
    onFalse: () =>
      evaluateMemoryFlag(options).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning("Could not evaluate the agent memory flag", cause).pipe(
            Effect.as(false),
          ),
        ),
      ),
  });
});

export interface MemoryOffSkipOptions {
  readonly job: string;
  readonly organizationId: string;
}

export const logMemoryOff = ({ job, organizationId }: MemoryOffSkipOptions) =>
  Effect.logInfo("Skipped agent memory work because memory is turned off", {
    job,
    organizationId,
  });
