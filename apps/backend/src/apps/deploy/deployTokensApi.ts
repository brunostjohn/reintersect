import { HttpApiBuilder } from "@effect/platform";
import { ReintersectAppApi } from "@reintersect/api/apps";
import { Effect } from "effect";
import { preventTokenCaching } from "#apps/install/tokenResponses";
import { exchangeGithubOidcToken } from "./exchange";

export const ReintersectAppDeployTokensApiLive = HttpApiBuilder.group(
  ReintersectAppApi,
  "deployTokens",
  (handlers) =>
    handlers.handle("exchangeOidc", ({ payload }) =>
      preventTokenCaching.pipe(Effect.zipRight(exchangeGithubOidcToken(payload))),
    ),
);
