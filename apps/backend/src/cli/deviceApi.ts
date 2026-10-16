import { HttpApiBuilder } from "@effect/platform";
import { CurrentReintersectAppDeveloper, ReintersectAppApi } from "@reintersect/api/apps";
import { ReintersectApiServiceUnavailableError } from "@reintersect/api/errors";
import { appUrl } from "@reintersect/effect/utils";
import { Duration, Effect, Option, Predicate } from "effect";
import { preventTokenCaching } from "#apps/install/tokenResponses";
import { internalError, reintersectApiErrorFields } from "#public/errors";
import { consumeTokenBudget } from "#public/rateLimit";
import { clientAddress } from "#routes/calls/rateLimits";
import {
  CLI_DEVICE_POLL_INTERVAL_SECONDS,
  CLI_DEVICE_START_LIMIT,
  CLI_DEVICE_START_WINDOW,
  CLI_DEVICE_TTL,
  CLI_VERIFICATION_PATH,
} from "./constants";
import { pollCliDevice } from "./devicePoll";
import { createCliDevice } from "./deviceStore";
import { loadCliIdentity } from "./identity";

const SIGN_IN_UNAVAILABLE = "Signing in is temporarily unavailable. Try again shortly.";

const unavailableError = () =>
  new ReintersectApiServiceUnavailableError(reintersectApiErrorFields(SIGN_IN_UNAVAILABLE));

const unavailable = () => Effect.fail(unavailableError());

const consumeStartBudget = Effect.gen(function* () {
  const address = yield* clientAddress;

  yield* consumeTokenBudget({
    key: `cli:device-start:${address}`,
    limit: CLI_DEVICE_START_LIMIT,
    window: CLI_DEVICE_START_WINDOW,
    message: "Too many sign-in attempts. Try again in a few minutes.",
    unavailableMessage: SIGN_IN_UNAVAILABLE,
  });
});

const currentSession = Effect.gen(function* () {
  const developer = yield* CurrentReintersectAppDeveloper;

  if (developer.kind === "deploy") {
    return {
      kind: "deploy" as const,
      appId: developer.appId,
      repository: developer.repository,
      ref: developer.ref,
      previewOnly: developer.previewOnly,
    };
  }

  const identity = yield* loadCliIdentity(developer.memberId).pipe(
    Effect.mapError(unavailableError),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(internalError("The signed-in member could not be loaded.")),
        onSome: Effect.succeed,
      }),
    ),
  );

  return { kind: "member" as const, ...identity };
});

export const ReintersectCliApiLive = HttpApiBuilder.group(ReintersectAppApi, "cli", (handlers) =>
  handlers
    .handle(
      "startDevice",
      Effect.fn("reintersectAppApi.cli.startDevice")(function* ({ payload }) {
        yield* preventTokenCaching;
        yield* consumeStartBudget;

        const device = yield* createCliDevice(payload.host).pipe(
          Effect.retry({ times: 2, while: Predicate.isTagged("CliUserCodeCollisionError") }),
          Effect.catchTags({ RedisError: unavailable, CliUserCodeCollisionError: unavailable }),
        );
        const verificationUri = `${appUrl}${CLI_VERIFICATION_PATH}`;

        return {
          deviceCode: device.deviceCode,
          userCode: device.userCode,
          verificationUri,
          verificationUriComplete: `${verificationUri}?code=${device.userCode}`,
          interval: CLI_DEVICE_POLL_INTERVAL_SECONDS,
          expiresIn: Duration.toSeconds(CLI_DEVICE_TTL),
        };
      }),
    )
    .handle("pollDevice", ({ payload }) =>
      preventTokenCaching.pipe(
        Effect.zipRight(pollCliDevice(payload.deviceCode)),
        Effect.catchTag("RedisError", unavailable),
      ),
    )
    .handle("session", () => currentSession),
);
