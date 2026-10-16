import { HttpApiBuilder } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { Effect } from "effect";
import { exchangeAuthorizationCode } from "./tokenExchange";
import { preventTokenCaching } from "./tokenResponses";

export const ReintersectAppOAuthApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "oauth",
  (handlers) =>
    handlers.handle("token", ({ payload }) =>
      preventTokenCaching.pipe(Effect.zipRight(exchangeAuthorizationCode(payload))),
    ),
);
