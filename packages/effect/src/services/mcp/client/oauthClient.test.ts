import type { RecordedMcpRequest } from "#services/mcp/client/testing/fetch";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Layer, Option, Schema } from "effect";
import { McpCallTokenIssuerTestLayer } from "#services/mcp/client/testing/callTokens";
import { mcpClientEgressTestLayer, routedMcpFetch } from "#services/mcp/client/testing/fetch";
import { fixtureConnectorRow, fixtureSnapshotTool } from "#services/mcp/client/testing/prisma";
import { FIXTURE_TOOL_NAMES, v2FixtureHandler } from "#services/mcp/client/testing/servers";
import {
  clientEndpointsFor,
  McpOAuthClient,
  makeMcpOAuthClientIdentity,
} from "#services/mcp/oauth/clientIdentity";
import { importClientKey } from "#services/mcp/oauth/clientKey";
import { McpConnect } from "#services/mcp/oauth/connect";
import { McpCredentials } from "#services/mcp/oauth/credentials";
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
import { RedisTestLayer } from "#testFixtures/redis";
import { McpAppClients } from "./client";

const MEMBER = { memberId: "member_1", userId: "user_1", organizationId: "org_1" };

const CONNECTOR_ID = "connector_oauth";

const audienceOf = (token: string) =>
  Schema.decodeUnknownOption(Schema.parseJson(Schema.Struct({ aud: Schema.String })))(
    Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"),
  ).pipe(Option.map(({ aud }) => aud));

const setupHarness = Effect.gen(function* () {
  const identity = makeMcpOAuthClientIdentity(
    clientEndpointsFor(MCP_OAUTH_TEST_BASE_URL),
    yield* importClientKey(generateClientKeyJson()),
  );
  const server = yield* authorizationServerFixture({
    cimd: true,
    clientMetadataUrl: identity.clientMetadataUrl,
    clientMetadataDocument: identity.metadataDocument,
    jwksUrl: identity.jwksUrl,
    jwks: identity.jwks,
  });
  const oauthPrisma = makeMcpOAuthPrismaFixture([
    {
      id: CONNECTOR_ID,
      organizationId: MEMBER.organizationId,
      url: server.serverUrl,
      appId: null,
      issuer: null,
      status: "Active",
      registrationMode: "Cimd",
      staticClientId: null,
      staticClientSecretEnvelope: null,
    },
  ]);
  const base = yield* Effect.provide(PrismaService, oauthPrisma.layer);
  const connectorRow = fixtureConnectorRow({ id: CONNECTOR_ID, url: server.serverUrl });
  const prisma = Layer.succeed(PrismaService, {
    ...base,
    mcpConnector: {
      ...base.mcpConnector,
      findUnique: ({ where }: { where: { id: string } }) =>
        Effect.succeed(where.id === CONNECTOR_ID ? connectorRow : null),
    },
  } as unknown as PrismaService);
  const v2 = v2FixtureHandler();
  const accepted: Array<string> = [];
  const requests: Array<RecordedMcpRequest> = [];
  const mcpFetch = routedMcpFetch(
    {
      [new URL(server.serverUrl).host]: {
        handle: (request, token) => {
          const audienceMatches = Option.contains(audienceOf(token), server.serverUrl);
          const firstToken = accepted.length === 0 && requests.length === 1;

          if (!audienceMatches || firstToken)
            return Promise.resolve(Response.json({ error: "invalid_token" }, { status: 401 }));

          accepted.push(token);

          return v2(request, token);
        },
      },
    },
    (request) => {
      requests.push(request);
    },
  );
  const infrastructure = Layer.mergeAll(
    prisma,
    RedisTestLayer,
    AppSecretsEncryptionTestLayer,
    AnalyticsTestLayer,
    Layer.succeed(McpOAuthClient, McpOAuthClient.make(identity)),
    mcpOAuthEgressTestLayer(() => undefined),
    mcpClientEgressTestLayer(mcpFetch),
    McpCallTokenIssuerTestLayer,
  );
  const layer = McpAppClients.DefaultWithoutDependencies.pipe(
    Layer.provideMerge(
      Layer.mergeAll(
        McpConnect.DefaultWithoutDependencies,
        McpCredentials.DefaultWithoutDependencies,
      ),
    ),
    Layer.provideMerge(infrastructure),
  );

  return { identity, server, layer, accepted: () => [...accepted], requests: () => [...requests] };
});

describe("McpAppClients with member OAuth credentials", () => {
  it.live("calls tools with the member token and refreshes it under the lock after a 401", () =>
    Effect.scoped(
      Effect.gen(function* () {
        const harness = yield* setupHarness;

        const output = yield* Effect.gen(function* () {
          const connect = yield* McpConnect;
          const clients = yield* McpAppClients;

          const authorizationUrl = yield* connect
            .begin({ ...MEMBER, connectorId: CONNECTOR_ID })
            .pipe(Effect.flatMap(authorizationUrlOf));
          const callback = yield* Effect.promise(() =>
            simulateConsent(authorizationUrl, harness.identity.redirectUri),
          );
          yield* connect.complete({
            userId: MEMBER.userId,
            state: Option.fromNullable(callback.searchParams.get("state")),
            code: Option.fromNullable(callback.searchParams.get("code")),
            iss: Option.fromNullable(callback.searchParams.get("iss")),
            error: Option.none(),
          });

          const session = yield* clients.session();

          return yield* session.callTool({
            connectorId: CONNECTOR_ID,
            memberId: MEMBER.memberId,
            tool: fixtureSnapshotTool({ name: FIXTURE_TOOL_NAMES.search }),
            arguments: { query: "oauth" },
          });
        }).pipe(Effect.provide(harness.layer));

        const tokens = Array.dedupe(
          Array.filterMap(harness.requests(), ({ token }) => Option.fromNullable(token)),
        );

        expect(output.content).toEqual([{ type: "text", text: "results for oauth" }]);
        expect(harness.server.grants()).toEqual(["authorization_code", "refresh_token"]);
        expect(tokens).toHaveLength(2);
        expect(harness.accepted()).not.toContain(tokens[0]);
        expect(Array.map(harness.accepted(), audienceOf)).toContainEqual(
          Option.some(harness.server.serverUrl),
        );
      }),
    ),
  );
});
