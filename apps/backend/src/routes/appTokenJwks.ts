import { HttpLayerRouter, HttpServerResponse } from "@effect/platform";
import { AppTokenIssuer } from "@reintersect/effect/services";
import { Effect, Layer } from "effect";

const APP_TOKEN_JWKS_PATH = "/.well-known/reintersect/jwks.json";
const APP_TOKEN_JWKS_MAX_AGE_SECONDS = 300;

export const AppTokenJwksRoute = HttpLayerRouter.addAll(
  Effect.map(AppTokenIssuer, ({ publicJwks }) => [
    HttpLayerRouter.route("GET", APP_TOKEN_JWKS_PATH, () =>
      HttpServerResponse.unsafeJson(publicJwks, {
        headers: { "cache-control": `public, max-age=${APP_TOKEN_JWKS_MAX_AGE_SECONDS}` },
      }),
    ),
  ]),
).pipe(Layer.provide(AppTokenIssuer.Default));
