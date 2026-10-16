import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer } from "effect";
import { LinkBlockedError } from "#errors/linkFetch";
import { discoverAuthorization } from "./discovery";
import { McpOAuthEgress } from "./egress";

const SERVER_URL = "https://mcp.example.com/mcp";

const ISSUER = "https://auth.example.com";

const PROTECTED_RESOURCE_URL = "https://mcp.example.com/.well-known/oauth-protected-resource/mcp";

const AUTHORIZATION_SERVER_URL = "https://auth.example.com/.well-known/oauth-authorization-server";

const protectedResource = {
  resource: SERVER_URL,
  authorization_servers: [ISSUER],
  scopes_supported: ["read", "write"],
};

const authorizationServer = {
  issuer: ISSUER,
  authorization_endpoint: `${ISSUER}/authorize`,
  token_endpoint: `${ISSUER}/token`,
  registration_endpoint: `${ISSUER}/register`,
  response_types_supported: ["code"],
  code_challenge_methods_supported: ["S256"],
  client_id_metadata_document_supported: true,
};

const egressServing = (documents: ReadonlyMap<string, unknown>) =>
  Layer.succeed(
    McpOAuthEgress,
    McpOAuthEgress.make({
      fetch: async (input) =>
        documents.has(String(input))
          ? Response.json(documents.get(String(input)))
          : new Response(null, { status: 404 }),
      isSecureEndpoint: (url) => url.startsWith("https://"),
    }),
  );

const documentsWith = (overrides: Readonly<Record<string, unknown>> = {}) =>
  new Map<string, unknown>(
    Object.entries({
      [PROTECTED_RESOURCE_URL]: protectedResource,
      [AUTHORIZATION_SERVER_URL]: authorizationServer,
      ...overrides,
    }).filter(([, document]) => document !== undefined),
  );

const discoverWith = (documents: ReadonlyMap<string, unknown>) =>
  discoverAuthorization(SERVER_URL).pipe(Effect.provide(egressServing(documents)));

describe("discoverAuthorization", () => {
  it.effect("returns the authorization server, resource and supported scopes", () =>
    Effect.gen(function* () {
      const discovery = yield* discoverWith(documentsWith());

      expect(discovery.authorizationServerUrl).toBe(ISSUER);
      expect(discovery.resource).toBe(SERVER_URL);
      expect(discovery.scopesSupported).toEqual(["read", "write"]);
      expect(discovery.authorizationServer).toMatchObject({
        issuer: ISSUER,
        client_id_metadata_document_supported: true,
      });
    }),
  );

  it.effect("refuses the legacy origin fallback when protected resource metadata is missing", () =>
    Effect.gen(function* () {
      const error = yield* discoverWith(
        documentsWith({ [PROTECTED_RESOURCE_URL]: undefined }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "ProtectedResourceMetadataMissing" });
    }),
  );

  it.effect("refuses default endpoints when authorization server metadata is missing", () =>
    Effect.gen(function* () {
      const error = yield* discoverWith(
        documentsWith({ [AUTHORIZATION_SERVER_URL]: undefined }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "AuthorizationServerMetadataMissing" });
    }),
  );

  it.effect("refuses an authorization server that does not advertise PKCE methods", () =>
    Effect.gen(function* () {
      const { code_challenge_methods_supported: _, ...withoutPkce } = authorizationServer;

      const error = yield* discoverWith(
        documentsWith({ [AUTHORIZATION_SERVER_URL]: withoutPkce }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "PkceUnsupported" });
    }),
  );

  it.effect("refuses a protected resource that names another origin", () =>
    Effect.gen(function* () {
      const error = yield* discoverWith(
        documentsWith({
          [PROTECTED_RESOURCE_URL]: { ...protectedResource, resource: "https://evil.example/mcp" },
        }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "ResourceMismatch" });
    }),
  );

  it.effect("refuses metadata whose issuer does not echo the authorization server", () =>
    Effect.gen(function* () {
      const error = yield* discoverWith(
        documentsWith({
          [AUTHORIZATION_SERVER_URL]: { ...authorizationServer, issuer: "https://other.example" },
        }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "IssuerMismatch" });
    }),
  );

  it.effect("refuses insecure authorization endpoints", () =>
    Effect.gen(function* () {
      const error = yield* discoverWith(
        documentsWith({
          [AUTHORIZATION_SERVER_URL]: {
            ...authorizationServer,
            authorization_endpoint: "http://auth.example.com/authorize",
          },
        }),
      ).pipe(Effect.flip);

      expect(error).toMatchObject({ reason: "InsecureEndpoint" });
    }),
  );

  it.effect("reports blocked addresses from the egress guard", () =>
    Effect.gen(function* () {
      const error = yield* discoverAuthorization(SERVER_URL).pipe(
        Effect.provide(
          Layer.succeed(
            McpOAuthEgress,
            McpOAuthEgress.make({
              fetch: () =>
                Promise.reject(
                  new LinkBlockedError({ host: "mcp.example.com", message: "blocked" }),
                ),
              isSecureEndpoint: () => true,
            }),
          ),
        ),
        Effect.flip,
      );

      expect(error).toMatchObject({ reason: "BlockedAddress" });
    }),
  );
});
