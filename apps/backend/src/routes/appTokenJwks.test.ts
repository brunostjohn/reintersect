import { HttpLayerRouter } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Context, Effect, Layer } from "effect";
import { AppTokenJwksRoute } from "./appTokenJwks";

const JWKS_URL = "http://localhost/.well-known/reintersect/jwks.json";
const KID = "jwks-test";

const generateKey = async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const jwk = await crypto.subtle.exportKey("jwk", pair.privateKey);
  const d = jwk.d ?? "";

  return {
    d,
    publicJwk: { kty: "EC", crv: "P-256", alg: "ES256", use: "sig", kid: KID, x: jwk.x, y: jwk.y },
    json: JSON.stringify({
      kty: "EC",
      crv: "P-256",
      alg: "ES256",
      use: "sig",
      kid: KID,
      x: jwk.x,
      y: jwk.y,
      d,
    }),
  };
};

const KEY = await generateKey();

const JwksLayer = AppTokenJwksRoute.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["REINTERSECT_APP_JWT_PRIVATE_KEY", KEY.json]])),
    ),
  ),
);

const fetchJwks = Effect.acquireRelease(
  Effect.sync(() => HttpLayerRouter.toWebHandler(JwksLayer, { disableLogger: true })),
  ({ dispose }) => Effect.promise(dispose),
).pipe(
  Effect.flatMap(({ handler }) =>
    Effect.promise(() => handler(new Request(JWKS_URL), Context.empty())),
  ),
);

describe("app token JWKS route", () => {
  it.scoped("serves the public signing key set with a short public cache", () =>
    Effect.gen(function* () {
      const response = yield* fetchJwks;

      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(response.headers.get("cache-control")).toBe("public, max-age=300");
      expect(yield* Effect.promise(() => response.json())).toStrictEqual({
        keys: [KEY.publicJwk],
      });
    }),
  );

  it.scoped("never publishes a private key member", () =>
    Effect.gen(function* () {
      const response = yield* fetchJwks;

      const body = yield* Effect.promise(() => response.text());
      const { keys } = JSON.parse(body);

      expect(keys).toHaveLength(1);
      expect(keys[0]).not.toHaveProperty("d");
      expect(body).not.toContain(KEY.d);
    }),
  );
});
