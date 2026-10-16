import type { McpOAuthClientKey } from "./types";
import { randomUUID } from "node:crypto";
import { Clock, Config, Duration, Effect, Redacted } from "effect";
import { importEs256Key, signEs256Jws } from "#services/apps/signing/es256";
import { MCP_OAUTH_ASSERTION_LIFETIME } from "./constants";
import { McpOAuthClientConfigurationError } from "./errors";

const CLIENT_KEY_VARIABLE = "MCP_CLIENT_PRIVATE_KEY";

export const importClientKey = Effect.fn("mcpOAuth.importClientKey")(function* (encoded: string) {
  return yield* importEs256Key(encoded).pipe(
    Effect.catchTag(
      "Es256KeyMalformedError",
      () => new McpOAuthClientConfigurationError({ reason: "Malformed" }),
    ),
  );
});

export const configuredClientKey = Effect.gen(function* () {
  const configured = yield* Config.redacted(CLIENT_KEY_VARIABLE).pipe(
    Effect.mapError(() => new McpOAuthClientConfigurationError({ reason: "Missing" })),
  );

  return yield* importClientKey(Redacted.value(configured));
});

export interface SignClientAssertionOptions {
  readonly key: McpOAuthClientKey;
  readonly clientId: string;
  readonly audience: string;
}

export const signClientAssertion = Effect.fn("mcpOAuth.signClientAssertion")(function* ({
  key,
  clientId,
  audience,
}: SignClientAssertionOptions) {
  const issuedAt = Math.floor((yield* Clock.currentTimeMillis) / 1000);
  const expiresAt = issuedAt + Duration.toSeconds(MCP_OAUTH_ASSERTION_LIFETIME);

  return yield* signEs256Jws({
    key,
    typ: "JWT",
    claims: {
      iss: clientId,
      sub: clientId,
      aud: audience,
      iat: issuedAt,
      exp: expiresAt,
      jti: randomUUID(),
    },
  });
});
