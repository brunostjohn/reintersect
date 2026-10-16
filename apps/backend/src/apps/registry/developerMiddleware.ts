import {
  ReintersectAppDeveloperMiddleware,
  ReintersectAppTokenInvalidError,
  ReintersectAppTokenMissingError,
} from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { isAppBuilderToken, RedisClientService } from "@reintersect/effect/services";
import { Context, Effect, Layer, Match, type Redacted } from "effect";
import { authenticateAppBuilderToken } from "#apps/builder/agentToken";
import { isAppDeployToken } from "#apps/deploy/deployTokens";
import { authenticateAppDeployToken } from "#apps/deploy/developer";
import { authenticateApiKey } from "#public/auth/principal";
import { reintersectApiErrorFields } from "#public/errors";
import { BetterAuth } from "#services/index";

const tokenInvalid = (message: string) => () =>
  Effect.fail(new ReintersectAppTokenInvalidError(reintersectApiErrorFields(message)));

export const ReintersectAppDeveloperMiddlewareLive = Layer.effect(
  ReintersectAppDeveloperMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const db = yield* PrismaService;
    const redis = yield* RedisClientService;

    const deployServices = Context.make(PrismaService, db).pipe(
      Context.add(RedisClientService, redis),
    );
    const memberDeveloper = (token: Redacted.Redacted) =>
      authenticateApiKey({ auth, db, requiredAccess: "readWrite", token }).pipe(
        Effect.map(({ memberId, userId, workspaceId }) => ({
          kind: "member" as const,
          memberId,
          userId,
          workspaceId,
        })),
        Effect.catchTags({
          ReintersectApiKeyMissingError: () =>
            Effect.fail(
              new ReintersectAppTokenMissingError(
                reintersectApiErrorFields("A bearer developer token is required."),
              ),
            ),
          ReintersectApiKeyInvalidError: tokenInvalid("The developer token is invalid."),
          ReintersectApiKeyExpiredError: tokenInvalid("The developer token expired."),
          ReintersectApiMemberInactiveError: tokenInvalid(
            "The developer token member is inactive.",
          ),
          ReintersectApiSubscriptionRequiredError: tokenInvalid(
            "An active subscription is required.",
          ),
          ReintersectApiInsufficientAccessError: tokenInvalid(
            "Developer tokens need read-write access.",
          ),
        }),
      );

    return {
      bearer: Effect.fn("apps.developer.bearer")((token: Redacted.Redacted) =>
        Match.value(token).pipe(
          Match.when(isAppDeployToken, () =>
            authenticateAppDeployToken(token).pipe(Effect.provide(deployServices)),
          ),
          Match.when(isAppBuilderToken, () =>
            authenticateAppBuilderToken(token).pipe(Effect.provide(deployServices)),
          ),
          Match.orElse(() => memberDeveloper(token)),
        ),
      ),
    };
  }),
);
