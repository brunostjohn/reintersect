import type { CircleChatEnabledOptions } from "#circleChat/types";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_CHAT_FLAG, e2eFlagSwitchOf } from "@reintersect/effect/schema";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { dev } from "@reintersect/effect/utils";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { Array, Cache, Config, Duration, Effect, Equal, Exit, Hash, Option } from "effect";

const CIRCLE_CHAT_FLAG_CACHE_CAPACITY = 1000;
const CIRCLE_CHAT_FLAG_CACHE_TTL = Duration.seconds(60);
const MISSING_PRISMA = "PrismaService is missing where the Playwright circle chat switch is read";

const inPlaywright = Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false), Effect.orDie);

class OrganizationFlagKey implements Equal.Equal {
  constructor(
    readonly orgId: string,
    readonly userId: string,
  ) {}

  [Equal.symbol](that: Equal.Equal): boolean {
    return that instanceof OrganizationFlagKey && that.orgId === this.orgId;
  }

  [Hash.symbol](): number {
    return Hash.cached(this, Hash.string(this.orgId));
  }
}

const evaluateCircleChatFlag = Effect.fn("circleChat.evaluateFlag")(function* ({
  orgId,
  userId,
}: CircleChatEnabledOptions) {
  const posthog = yield* PosthogService;

  return yield* posthog.isFeatureEnabled(CIRCLE_CHAT_FLAG, {
    distinctId: userId,
    groups: { organization: orgId },
  });
});

export class CircleChatFlagCache extends Effect.Service<CircleChatFlagCache>()(
  "@reintersect/backend/CircleChatFlagCache",
  {
    effect: Effect.gen(function* () {
      const flags = yield* Cache.makeWith({
        capacity: CIRCLE_CHAT_FLAG_CACHE_CAPACITY,
        lookup: (key: OrganizationFlagKey) => evaluateCircleChatFlag(key),
        timeToLive: (exit) => (Exit.isSuccess(exit) ? CIRCLE_CHAT_FLAG_CACHE_TTL : Duration.zero),
      });

      return {
        isEnabled: ({ orgId, userId }: CircleChatEnabledOptions) =>
          flags.get(new OrganizationFlagKey(orgId, userId)),
      };
    }),
  },
) {}

const enabledInPlaywright = Effect.fn("circleChat.enabledInPlaywright")(function* (orgId: string) {
  const prisma = yield* Effect.serviceOption(PrismaService);

  if (Option.isNone(prisma)) return yield* Effect.dieMessage(MISSING_PRISMA);

  const organization = yield* prisma.value.organization
    .findUnique({ where: { id: orgId }, select: { metadata: true } })
    .pipe(Effect.map(Option.fromNullable), Effect.orDie);
  const { e2eFlagsOff } = e2eFlagSwitchOf(
    Option.getOrNull(Option.flatMapNullable(organization, ({ metadata }) => metadata)),
  );

  return !Array.some(e2eFlagsOff, (off) => off === CIRCLE_CHAT_FLAG);
});

export const circleChatEnabled = Effect.fn("circleChat.enabled")(function* (
  options: CircleChatEnabledOptions,
) {
  const flags = yield* CircleChatFlagCache;

  if (yield* inPlaywright) return yield* enabledInPlaywright(options.orgId);

  return yield* Effect.if(dev, {
    onTrue: () => Effect.succeed(true),
    onFalse: () =>
      flags
        .isEnabled(options)
        .pipe(
          Effect.catchTag("PosthogError", (error) =>
            Effect.logWarning("Could not evaluate the circle chat flag", error).pipe(
              Effect.as(false),
            ),
          ),
        ),
  });
});

export const circleChatFlagHook = (enabled: boolean) =>
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(enabled) });
