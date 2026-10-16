import {
  HttpApiBuilder,
  HttpApiSecurity,
  HttpLayerRouter,
  HttpServerResponse,
} from "@effect/platform";
import { APP_DEV_RELAY_PATH } from "@reintersect/api/apps";
import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";
import { authenticateApiKey } from "#public/auth/principal";
import { BetterAuth } from "#services/index";
import { runAppDevRelaySession } from "./session";

const PRIVATE_HEADERS = { "cache-control": "no-store" };

const rejected = (status: number) => () =>
  Effect.succeed(HttpServerResponse.empty({ status, headers: PRIVATE_HEADERS }));

export const AppDevRelayRoute = HttpLayerRouter.route(
  "GET",
  APP_DEV_RELAY_PATH,
  Effect.fn("apps.devRelay.route")(function* (request) {
    const auth = yield* BetterAuth;
    const db = yield* PrismaService;

    const token = yield* HttpApiBuilder.securityDecode(HttpApiSecurity.bearer);

    return yield* authenticateApiKey({ auth, db, requiredAccess: "readWrite", token }).pipe(
      Effect.flatMap((developer) =>
        request.upgrade.pipe(
          Effect.flatMap((socket) => runAppDevRelaySession({ socket, developer })),
        ),
      ),
      Effect.as(HttpServerResponse.empty()),
      Effect.catchTags({
        ReintersectApiKeyMissingError: rejected(401),
        ReintersectApiKeyInvalidError: rejected(401),
        ReintersectApiKeyExpiredError: rejected(401),
        ReintersectApiInsufficientAccessError: rejected(403),
        ReintersectApiMemberInactiveError: rejected(403),
        ReintersectApiSubscriptionRequiredError: rejected(402),
        ReintersectApiRateLimitExceededError: rejected(429),
        ReintersectApiServiceUnavailableError: rejected(503),
        RequestError: rejected(400),
      }),
    );
  }),
);
