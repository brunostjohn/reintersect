import type { FeatureFlagNames } from "@reintersect/effect/services/posthog";
import { PrismaService } from "@reintersect/database";
import { dev } from "@reintersect/effect";
import { E2E_SWITCHABLE_FLAGS, e2eFlagSwitchOf } from "@reintersect/effect/schema";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { Array, Config, Effect, FiberRef, Option } from "effect";

export const AGENT_MEMORY_FLAG = "agent-memory";

export const MemoryFeatureGateOverride = FiberRef.unsafeMake(false);

const CHAT_JOBS_ON_BY_DEFAULT_IN_PLAYWRIGHT = false;

const inPlaywright = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false), Effect.orDie);

export interface MemoryEnabledOptions {
  readonly organizationId: string;
  readonly userId?: string;
}

export interface OrganizationFlagOptions extends MemoryEnabledOptions {
  readonly flag: FeatureFlagNames;
}

const evaluateForOrganization = Effect.fn("memory.flag.evaluate")(function* ({
  flag,
  organizationId,
  userId,
}: OrganizationFlagOptions) {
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

  return yield* posthog.isFeatureEnabled(flag, {
    distinctId,
    groups: { organization: organizationId },
    personProperties: Option.match(person, {
      onNone: () => ({}),
      onSome: ({ email }) => ({ email }),
    }),
  });
});

const enabledInPlaywright = Effect.fn("memory.flag.playwright")(function* ({
  flag,
  organizationId,
}: OrganizationFlagOptions) {
  const db = yield* PrismaService;

  if (!Array.some(E2E_SWITCHABLE_FLAGS, (switchable) => switchable === flag)) return false;

  const organization = yield* db.organization
    .findUnique({ where: { id: organizationId }, select: { metadata: true } })
    .pipe(Effect.map(Option.fromNullable), Effect.orDie);
  const { e2eFlagsOff, e2eWorkerFlagsOn } = e2eFlagSwitchOf(
    Option.getOrNull(Option.flatMapNullable(organization, ({ metadata }) => metadata)),
  );

  if (Array.some(e2eFlagsOff, (off) => off === flag)) return false;

  return CHAT_JOBS_ON_BY_DEFAULT_IN_PLAYWRIGHT || Array.some(e2eWorkerFlagsOn, (on) => on === flag);
});

export const evaluateOrganizationFlag = Effect.fn("memory.flag.organization")(function* (
  options: OrganizationFlagOptions,
) {
  if (yield* inPlaywright) return yield* enabledInPlaywright(options);
  if (yield* FiberRef.get(MemoryFeatureGateOverride)) return true;

  return yield* Effect.if(dev, {
    onTrue: () => Effect.succeed(true),
    onFalse: () =>
      evaluateForOrganization(options).pipe(
        Effect.catchAllCause((cause) =>
          Effect.logWarning(`Could not evaluate the ${options.flag} flag`, cause).pipe(
            Effect.as(false),
          ),
        ),
      ),
  });
});

export const memoryEnabled = Effect.fn("memory.flag")((options: MemoryEnabledOptions) =>
  evaluateOrganizationFlag({ flag: AGENT_MEMORY_FLAG, ...options }),
);

export interface MemoryOffSkipOptions {
  readonly job: string;
  readonly organizationId: string;
}

export const logMemoryOff = ({ job, organizationId }: MemoryOffSkipOptions) =>
  Effect.logInfo("Skipped agent memory work because memory is turned off", {
    job,
    organizationId,
  });
