import type { RecordedOAuthRequest } from "#services/mcp/oauth/testing/layers";
import type { FixtureConnector } from "#services/mcp/oauth/testing/prisma";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, Redacted, Schema } from "effect";
import { AppSecretsEncryption } from "#services/agentEnvironmentEncryption/appSecrets";
import {
  authorizationServerFixture,
  simulateConsent,
} from "#services/mcp/oauth/testing/authorizationServer";
import {
  authorizationUrlOf,
  generateClientKeyJson,
  MCP_OAUTH_TEST_BASE_URL,
  mcpOAuthEgressTestLayer,
} from "#services/mcp/oauth/testing/layers";
import { makeMcpOAuthPrismaFixture } from "#services/mcp/oauth/testing/prisma";
import { AnalyticsTestLayer } from "#testFixtures/analytics";
import { AppSecretsEncryptionTestLayer } from "#testFixtures/appSecretsEncryption";
import { PosthogTest } from "#testFixtures/posthog";
import { RedisTestLayer } from "#testFixtures/redis";
import { clientEndpointsFor, McpOAuthClient, makeMcpOAuthClientIdentity } from "./clientIdentity";
import { importClientKey } from "./clientKey";
import { McpConnect } from "./connect";
import { McpCredentials } from "./credentials";
import { McpOAuthCredentialJson } from "./schemas";

const MEMBER = { memberId: "member_1", userId: "user_1", organizationId: "org_1" };

const SECOND_MEMBER = { ...MEMBER, memberId: "member_2", userId: "user_2" };

type ConnectingMember = typeof MEMBER;

const CONNECTOR_ID = "connector_1";

const STATIC_CLIENT = { client_id: "static-client", client_secret: "static-secret" };

interface HarnessOptions {
  readonly cimd: boolean;
  readonly connector?: Partial<FixtureConnector>;
  readonly staticClient?: boolean;
}

const claimsOf = (token: string) =>
  Schema.decodeUnknownSync(
    Schema.parseJson(Schema.Struct({ aud: Schema.String, scope: Schema.String })),
  )(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));

const setupHarness = Effect.fn("mcpOAuth.test.setupHarness")(function* (options: HarnessOptions) {
  const identity = makeMcpOAuthClientIdentity(
    clientEndpointsFor(MCP_OAUTH_TEST_BASE_URL),
    yield* importClientKey(generateClientKeyJson()),
  );
  const server = yield* authorizationServerFixture({
    cimd: options.cimd,
    clientMetadataUrl: identity.clientMetadataUrl,
    clientMetadataDocument: identity.metadataDocument,
    jwksUrl: identity.jwksUrl,
    jwks: identity.jwks,
    staticClients: options.staticClient
      ? [{ ...STATIC_CLIENT, redirect_uris: [identity.redirectUri] }]
      : [],
  });
  const staticClientSecretEnvelope = yield* Effect.flatMap(AppSecretsEncryption, (secrets) =>
    secrets.seal({
      purpose: "mcp-connector-client-secret",
      subject: [CONNECTOR_ID],
      value: Redacted.make(STATIC_CLIENT.client_secret),
    }),
  ).pipe(Effect.provide(AppSecretsEncryptionTestLayer));
  const prisma = makeMcpOAuthPrismaFixture([
    {
      id: CONNECTOR_ID,
      organizationId: MEMBER.organizationId,
      url: server.serverUrl,
      appId: null,
      issuer: null,
      status: "Active",
      registrationMode: options.staticClient ? "Static" : "Cimd",
      staticClientId: options.staticClient ? STATIC_CLIENT.client_id : null,
      staticClientSecretEnvelope: options.staticClient ? staticClientSecretEnvelope : null,
      ...options.connector,
    },
  ]);
  const requests: Array<RecordedOAuthRequest> = [];
  const layer = Layer.mergeAll(
    McpConnect.DefaultWithoutDependencies,
    McpCredentials.DefaultWithoutDependencies,
  ).pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        prisma.layer,
        RedisTestLayer,
        AppSecretsEncryptionTestLayer,
        AnalyticsTestLayer,
        Layer.succeed(McpOAuthClient, McpOAuthClient.make(identity)),
        mcpOAuthEgressTestLayer((request) => {
          requests.push(request);
        }),
      ),
    ),
  );

  return { identity, server, prisma, layer, requests: () => [...requests] };
});

type Harness = Effect.Effect.Success<ReturnType<typeof setupHarness>>;

const authorize = Effect.fn("mcpOAuth.test.authorize")(function* (
  harness: Harness,
  scope?: string,
  member: ConnectingMember = MEMBER,
) {
  const connect = yield* McpConnect;

  const authorizationUrl = yield* connect
    .begin({
      ...member,
      connectorId: CONNECTOR_ID,
      scope,
      returnTo: "/agents/conversation_1",
      conversationId: "conversation_1",
    })
    .pipe(Effect.flatMap(authorizationUrlOf));
  const callback = yield* Effect.promise(() =>
    simulateConsent(authorizationUrl, harness.identity.redirectUri),
  );

  return { authorizationUrl: new URL(authorizationUrl), callback };
});

const callbackParams = (callback: URL, member: ConnectingMember = MEMBER) => ({
  userId: member.userId,
  state: Option.fromNullable(callback.searchParams.get("state")),
  code: Option.fromNullable(callback.searchParams.get("code")),
  iss: Option.fromNullable(callback.searchParams.get("iss")),
  error: Option.fromNullable(callback.searchParams.get("error")),
});

const connectMember = Effect.fn("mcpOAuth.test.connectMember")(function* (
  harness: Harness,
  scope?: string,
  member: ConnectingMember = MEMBER,
) {
  const connect = yield* McpConnect;

  const authorized = yield* authorize(harness, scope, member);
  const completed = yield* connect.complete(callbackParams(authorized.callback, member));

  return { ...authorized, completed };
});

const rejectedRefresh = Effect.fn("mcpOAuth.test.rejectedRefresh")(function* (
  connectionId: string,
) {
  const credentials = yield* McpCredentials;

  const current = yield* credentials.accessToken(connectionId);

  return yield* credentials.refreshLocked({
    connectionId,
    rejectedToken: Redacted.value(current.token),
  });
});

const withHarness = <A, E>(
  options: HarnessOptions,
  body: (
    harness: Harness,
  ) => Effect.Effect<A, E, McpConnect | McpCredentials | PosthogTest | AppSecretsEncryption>,
) =>
  Effect.scoped(
    Effect.gen(function* () {
      const harness = yield* setupHarness(options);

      return yield* body(harness).pipe(Effect.provide(harness.layer));
    }),
  );

describe("MCP OAuth connect flow", () => {
  it.live("connects through the client metadata document with PKCE, resource and iss", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const credentials = yield* McpCredentials;
        const posthog = yield* PosthogTest;

        const { authorizationUrl, callback, completed } = yield* connectMember(harness);

        const params = authorizationUrl.searchParams;
        const [connection] = harness.prisma.connections();
        const token = yield* credentials.accessToken(completed.connectionId);
        const claims = claimsOf(Redacted.value(token.token));
        const events = yield* posthog.getCapturedEvents;

        expect(params.get("client_id")).toBe(harness.identity.clientMetadataUrl);
        expect(params.get("code_challenge_method")).toBe("S256");
        expect(params.get("resource")).toBe(harness.server.serverUrl);
        expect(params.get("redirect_uri")).toBe(harness.identity.redirectUri);
        expect(params.get("scope")?.split(" ")).toEqual(["read", "write", "offline_access"]);
        expect(callback.searchParams.get("iss")).toBe(harness.server.issuer);
        expect(completed).toMatchObject({
          connectorId: CONNECTOR_ID,
          memberId: MEMBER.memberId,
          returnTo: Option.some("/agents/conversation_1"),
          conversationId: Option.some("conversation_1"),
        });
        expect(connection?.grantedScopes).toEqual(expect.arrayContaining(["read", "write"]));
        expect(connection?.credentialEnvelope).not.toContain(Redacted.value(token.token));
        expect(claims.aud).toBe(harness.server.serverUrl);
        expect(harness.server.grants()).toEqual(["authorization_code"]);
        expect(Array.filter(harness.requests(), ({ url }) => url.endsWith("/reg"))).toHaveLength(0);
        expect(events.map(({ event }) => event)).toContain("mcp_connection_connected");
        expect(
          events.find(({ event }) => event === "mcp_connection_connected")?.properties,
        ).toMatchObject({
          connector_id: CONNECTOR_ID,
          connection_id: completed.connectionId,
          connector_kind: "custom",
          registration_mode: "cimd",
          reconnect: false,
          scope_widened: false,
          from_agent: true,
        });
      }),
    ),
  );

  it.live("registers dynamically without a scope and reuses the registration", () =>
    withHarness({ cimd: false, connector: { registrationMode: "Dcr" } }, (harness) =>
      Effect.gen(function* () {
        const credentials = yield* McpCredentials;

        const first = yield* connectMember(harness);
        yield* authorize(harness);

        const registrationRequests = Array.filter(
          harness.requests(),
          ({ method, url }) => method === "POST" && url.endsWith("/reg"),
        );
        const [registration] = harness.prisma.registrations();
        const token = yield* credentials.accessToken(first.completed.connectionId);

        expect(registrationRequests).toHaveLength(1);
        expect(JSON.parse(registrationRequests[0]?.body ?? "{}")).not.toHaveProperty("scope");
        expect(registration).toMatchObject({ issuer: harness.server.issuer });
        expect(registration?.clientSecretEnvelope).not.toContain("secret");
        expect(first.authorizationUrl.searchParams.get("client_id")).toBe(registration?.clientId);
        expect(claimsOf(Redacted.value(token.token)).aud).toBe(harness.server.serverUrl);
      }),
    ),
  );

  it.live("uses the admin static client before the client metadata document", () =>
    withHarness({ cimd: true, staticClient: true }, (harness) =>
      Effect.gen(function* () {
        const credentials = yield* McpCredentials;

        const { authorizationUrl, completed } = yield* connectMember(harness);
        const refreshed = yield* credentials.refreshLocked({
          connectionId: completed.connectionId,
          rejectedToken: Redacted.value(
            (yield* credentials.accessToken(completed.connectionId)).token,
          ),
        });

        expect(authorizationUrl.searchParams.get("client_id")).toBe(STATIC_CLIENT.client_id);
        expect(harness.server.grants()).toEqual(["authorization_code", "refresh_token"]);
        expect(claimsOf(Redacted.value(refreshed.token)).aud).toBe(harness.server.serverUrl);
      }),
    ),
  );

  it.live("accepts each state once and only for the member who started it", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const connect = yield* McpConnect;

        const replayed = yield* authorize(harness);
        yield* connect.complete(callbackParams(replayed.callback));
        const replay = yield* connect.complete(callbackParams(replayed.callback)).pipe(Effect.flip);

        const hijacked = yield* authorize(harness);
        const otherMember = yield* connect
          .complete({ ...callbackParams(hijacked.callback), userId: "user_2" })
          .pipe(Effect.flip);
        const afterwards = yield* connect
          .complete(callbackParams(hijacked.callback))
          .pipe(Effect.flip);

        expect(replay._tag).toBe("McpOAuthStateInvalidError");
        expect(otherMember._tag).toBe("McpOAuthSessionMismatchError");
        expect(afterwards._tag).toBe("McpOAuthStateInvalidError");
      }),
    ),
  );

  it.live("validates iss before surfacing an authorization error", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const connect = yield* McpConnect;

        const tampered = yield* authorize(harness);
        const mixUp = yield* connect
          .complete({
            ...callbackParams(tampered.callback),
            iss: Option.some("https://evil.example"),
          })
          .pipe(Effect.flip);

        const denied = yield* authorize(harness);
        const deniedState = denied.callback.searchParams.get("state");
        const deniedWithoutIss = yield* connect
          .complete({
            ...callbackParams(denied.callback),
            code: Option.none(),
            iss: Option.none(),
            error: Option.some("access_denied"),
          })
          .pipe(Effect.flip);

        const refused = yield* authorize(harness);
        const refusal = yield* connect
          .complete({
            ...callbackParams(refused.callback),
            code: Option.none(),
            error: Option.some("access_denied"),
          })
          .pipe(Effect.flip);

        expect(deniedState).not.toBeNull();
        expect(mixUp._tag).toBe("McpOAuthIssuerMismatchError");
        expect(deniedWithoutIss._tag).toBe("McpOAuthIssuerMismatchError");
        expect(refusal).toMatchObject({
          _tag: "McpOAuthAuthorizationDeniedError",
          reason: "AccessDenied",
        });
        expect(harness.prisma.connections()).toHaveLength(0);
      }),
    ),
  );

  it.live("refreshes once under concurrency and keeps the connection usable", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const credentials = yield* McpCredentials;

        const { completed } = yield* connectMember(harness);
        const initial = yield* credentials.accessToken(completed.connectionId);
        const rejectedToken = Redacted.value(initial.token);

        const refreshed = yield* Effect.all(
          Array.makeBy(5, () =>
            credentials.refreshLocked({ connectionId: completed.connectionId, rejectedToken }),
          ),
          { concurrency: "unbounded" },
        );
        const tokens = new Set(refreshed.map(({ token }) => Redacted.value(token)));
        const current = yield* credentials.accessToken(completed.connectionId);

        expect(tokens.size).toBe(1);
        expect(tokens.has(rejectedToken)).toBe(false);
        expect(Redacted.value(current.token)).toBe([...tokens][0]);
        expect(harness.server.grants()).toEqual(["authorization_code", "refresh_token"]);
        expect(harness.prisma.connections()[0]?.refreshFailedAt).toBeNull();
      }),
    ),
  );

  it.live("asks for reauthorization when the refresh token is rejected", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const credentials = yield* McpCredentials;
        const secrets = yield* AppSecretsEncryption;

        const { completed } = yield* connectMember(harness);
        const binding = {
          purpose: "mcp-connection-credential" as const,
          subject: [CONNECTOR_ID, MEMBER.memberId],
        };
        const envelope = harness.prisma.connections()[0]?.credentialEnvelope ?? "";
        const credential = yield* secrets
          .open({ ...binding, envelope })
          .pipe(
            Effect.flatMap((opened) =>
              Schema.decode(McpOAuthCredentialJson)(Redacted.value(opened)),
            ),
          );
        const corrupted = yield* Schema.encode(McpOAuthCredentialJson)({
          ...credential,
          refreshToken: "revoked-refresh-token",
        });
        harness.prisma.replaceCredential(
          completed.connectionId,
          yield* secrets.seal({ ...binding, value: Redacted.make(corrupted) }),
        );

        const error = yield* credentials
          .refreshLocked({
            connectionId: completed.connectionId,
            rejectedToken: credential.accessToken,
          })
          .pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "McpConnectionReauthorizationRequiredError",
          reason: "RefreshRejected",
        });
        expect(harness.prisma.connections()[0]?.refreshFailedAt).toBeInstanceOf(Date);
      }),
    ),
  );

  it.live("keeps granted scopes when a step-up asks for more", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* connectMember(harness, "read");
        const stepUp = yield* connectMember(harness, "write");

        const events = yield* posthog.getCapturedEvents;
        const connected = events.filter(({ event }) => event === "mcp_connection_connected");

        expect(stepUp.authorizationUrl.searchParams.get("scope")?.split(" ")).toEqual(
          expect.arrayContaining(["read", "write", "offline_access"]),
        );
        expect(harness.prisma.connections()).toHaveLength(1);
        expect(harness.prisma.connections()[0]?.grantedScopes).toEqual(
          expect.arrayContaining(["read", "write"]),
        );
        expect(connected.at(-1)?.properties).toMatchObject({
          reconnect: true,
          scope_widened: true,
        });
      }),
    ),
  );

  it.live("connects even when analytics delivery fails", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const posthog = yield* PosthogTest;

        yield* posthog.failCaptures;
        const { completed } = yield* connectMember(harness);

        const events = yield* posthog.getCapturedEvents;

        expect(harness.prisma.connections().map(({ id }) => id)).toEqual([completed.connectionId]);
        expect(events).toHaveLength(0);
      }),
    ),
  );

  it.live("hands turns a minimal auth provider that refreshes after a rejection", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const credentials = yield* McpCredentials;

        const { completed } = yield* connectMember(harness);
        const provider = yield* credentials.authProvider(completed.connectionId);

        const first = yield* Effect.promise(() => provider.token());
        yield* Effect.promise(() => provider.onUnauthorized());
        const second = yield* Effect.promise(() => provider.token());

        expect(first).toBeDefined();
        expect(second).not.toBe(first);
        expect(harness.server.grants()).toEqual(["authorization_code", "refresh_token"]);
      }),
    ),
  );

  it.live("refuses disabled connectors and needs no authorization for signed ones", () =>
    Effect.gen(function* () {
      const disabled = yield* withHarness({ cimd: true, connector: { status: "Disabled" } }, () =>
        Effect.flatMap(McpConnect, (connect) =>
          connect.begin({ ...MEMBER, connectorId: CONNECTOR_ID }),
        ),
      ).pipe(Effect.flip);
      const signed = yield* withHarness(
        { cimd: true, connector: { registrationMode: "ReintersectAuth" } },
        (harness) =>
          Effect.flatMap(McpConnect, (connect) =>
            connect.begin({ ...MEMBER, connectorId: CONNECTOR_ID }),
          ).pipe(Effect.map((begun) => ({ begun, requests: harness.requests() }))),
      );
      const elsewhere = yield* withHarness({ cimd: true }, () =>
        Effect.flatMap(McpConnect, (connect) =>
          connect.begin({ ...MEMBER, organizationId: "org_2", connectorId: CONNECTOR_ID }),
        ),
      ).pipe(Effect.flip);

      expect(disabled).toMatchObject({ _tag: "McpConnectorUnavailableError", reason: "Disabled" });
      expect(signed).toEqual({ begun: { _tag: "Ready" }, requests: [] });
      expect(elsewhere._tag).toBe("McpConnectorNotFoundError");
    }),
  );

  it.live("refuses to connect once the pinned authorization server changes", () =>
    withHarness({ cimd: true, connector: { issuer: "https://previous.example" } }, () =>
      Effect.gen(function* () {
        const connect = yield* McpConnect;

        const error = yield* connect
          .begin({ ...MEMBER, connectorId: CONNECTOR_ID })
          .pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "McpOAuthDiscoveryError",
          reason: "AuthorizationServerChanged",
        });
      }),
    ),
  );

  it.live("asks for reauthorization when the connector moves to another resource", () =>
    withHarness({ cimd: true }, (harness) =>
      Effect.gen(function* () {
        const credentials = yield* McpCredentials;

        const { completed } = yield* connectMember(harness);
        harness.prisma.moveConnector(CONNECTOR_ID, "https://moved.example/mcp");
        const error = yield* credentials.accessToken(completed.connectionId).pipe(Effect.flip);

        expect(error).toMatchObject({
          _tag: "McpConnectionReauthorizationRequiredError",
          connectionId: completed.connectionId,
          reason: "ResourceChanged",
        });
      }),
    ),
  );

  it.live("keeps each credential on its own dynamic client and forgets only a rejected one", () =>
    withHarness({ cimd: false, connector: { registrationMode: "Dcr" } }, (harness) =>
      Effect.gen(function* () {
        const secrets = yield* AppSecretsEncryption;

        const first = yield* connectMember(harness);
        const [original] = harness.prisma.registrations();
        harness.prisma.expireRegistration(original?.clientId ?? "", new Date(Date.now() + 60_000));
        const second = yield* connectMember(harness, undefined, SECOND_MEMBER);

        const clientIds = harness.prisma.registrations().map(({ clientId }) => clientId);
        yield* rejectedRefresh(first.completed.connectionId);

        harness.prisma.replaceRegistrationSecret(
          original?.clientId ?? "",
          yield* secrets.seal({
            purpose: "mcp-registration-client-secret",
            subject: [harness.server.issuer, original?.clientId ?? ""],
            value: Redacted.make("not-the-secret"),
          }),
        );
        const rejected = yield* rejectedRefresh(first.completed.connectionId).pipe(Effect.flip);
        yield* rejectedRefresh(second.completed.connectionId);

        expect(new Set(clientIds).size).toBe(2);
        expect(second.authorizationUrl.searchParams.get("client_id")).not.toBe(original?.clientId);
        expect(rejected).toMatchObject({
          _tag: "McpConnectionReauthorizationRequiredError",
          reason: "RefreshRejected",
        });
        expect(harness.prisma.registrations().map(({ clientId }) => clientId)).toEqual(
          clientIds.filter((clientId) => clientId !== original?.clientId),
        );
        expect(harness.server.grants()).toEqual([
          "authorization_code",
          "authorization_code",
          "refresh_token",
          "refresh_token",
        ]);
      }),
    ),
  );
});
