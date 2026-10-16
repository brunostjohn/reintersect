import { ConfigProvider, Layer } from "effect";
import { AppTokenIssuer } from "#services/apps/signing/tokenIssuer";

const ES256 = { name: "ECDSA", namedCurve: "P-256" } as const;

const jwtKey = await crypto.subtle
  .generateKey(ES256, true, ["sign", "verify"])
  .then((pair) => crypto.subtle.exportKey("jwk", pair.privateKey))
  .then((jwk) =>
    JSON.stringify({
      kty: "EC",
      crv: "P-256",
      alg: "ES256",
      use: "sig",
      kid: "mcp-call-test",
      x: jwk.x,
      y: jwk.y,
      d: jwk.d,
    }),
  );

export const McpCallTokenIssuerTestLayer = AppTokenIssuer.Default.pipe(
  Layer.provide(
    Layer.setConfigProvider(
      ConfigProvider.fromMap(new Map([["REINTERSECT_APP_JWT_PRIVATE_KEY", jwtKey]])),
    ),
  ),
);
