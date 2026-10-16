import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Schema } from "effect";
import { generateClientKeyJson } from "#services/mcp/oauth/testing/layers";
import { backendUrl } from "#utils/appUrl";
import { McpOAuthClient } from "./clientIdentity";

const withClientKey = <A, E>(effect: Effect.Effect<A, E, McpOAuthClient>, key: string) =>
  effect.pipe(
    Effect.provide(McpOAuthClient.Default),
    Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["MCP_CLIENT_PRIVATE_KEY", key]]))),
  );

const decodeSegment = (segment: string) =>
  Schema.decodeUnknownSync(
    Schema.parseJson(Schema.Record({ key: Schema.String, value: Schema.Unknown })),
  )(Buffer.from(segment, "base64url").toString("utf8"));

describe("McpOAuthClient", () => {
  it.effect("publishes a client metadata document that authenticates with private_key_jwt", () =>
    withClientKey(
      Effect.gen(function* () {
        const client = yield* McpOAuthClient;

        const document = client.metadataDocument;

        expect(document.client_id).toBe(
          new URL("/oauth/mcp-client-metadata.json", backendUrl).href,
        );
        expect(document.redirect_uris).toEqual([
          new URL("/integrations/mcp/callback", backendUrl).href,
        ]);
        expect(document.jwks_uri).toBe(new URL("/oauth/mcp-jwks.json", backendUrl).href);
        expect(document.token_endpoint_auth_method).toBe("private_key_jwt");
        expect(document.token_endpoint_auth_methods_supported).toEqual(["none", "private_key_jwt"]);
        expect(document.grant_types).toEqual(["authorization_code", "refresh_token"]);
      }),
      generateClientKeyJson(),
    ),
  );

  it.effect("publishes only the public half of the key", () =>
    withClientKey(
      Effect.gen(function* () {
        const client = yield* McpOAuthClient;

        const [key] = client.jwks.keys;

        expect(key).toMatchObject({ kty: "EC", crv: "P-256", alg: "ES256", use: "sig" });
        expect(key).not.toHaveProperty("d");
      }),
      generateClientKeyJson(),
    ),
  );

  it.effect("signs a client assertion the public key verifies", () =>
    withClientKey(
      Effect.gen(function* () {
        const client = yield* McpOAuthClient;

        const assertion = yield* client.clientAssertion("https://issuer.example");
        const [header = "", claims = "", signature = ""] = assertion.split(".");
        const [jwk] = client.jwks.keys;
        const publicKey = yield* Effect.promise(() =>
          crypto.subtle.importKey(
            "jwk",
            { ...jwk },
            { name: "ECDSA", namedCurve: "P-256" },
            false,
            ["verify"],
          ),
        );
        const verified = yield* Effect.promise(() =>
          crypto.subtle.verify(
            { name: "ECDSA", hash: "SHA-256" },
            publicKey,
            Buffer.from(signature, "base64url"),
            new TextEncoder().encode(`${header}.${claims}`),
          ),
        );

        expect(verified).toBe(true);
        expect(decodeSegment(header)).toMatchObject({ alg: "ES256", kid: "mcp-client-test" });
        expect(decodeSegment(claims)).toMatchObject({
          iss: client.clientMetadataUrl,
          sub: client.clientMetadataUrl,
          aud: "https://issuer.example",
        });
      }),
      generateClientKeyJson(),
    ),
  );

  it.effect("fails to build without a well-formed key", () =>
    Effect.gen(function* () {
      const malformed = yield* withClientKey(Effect.asVoid(McpOAuthClient), '{"kty":"RSA"}').pipe(
        Effect.flip,
      );
      const missing = yield* Effect.asVoid(McpOAuthClient).pipe(
        Effect.provide(McpOAuthClient.Default),
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
        Effect.flip,
      );

      expect(malformed).toMatchObject({
        _tag: "McpOAuthClientConfigurationError",
        reason: "Malformed",
      });
      expect(missing).toMatchObject({
        _tag: "McpOAuthClientConfigurationError",
        reason: "Missing",
      });
    }),
  );
});
