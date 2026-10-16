import type { FetchLike } from "@modelcontextprotocol/client";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, Schema } from "effect";
import { AppTokenIssuer } from "#services/apps/signing/tokenIssuer";
import { McpCallTokenIssuerTestLayer } from "#services/mcp/client/testing/callTokens";
import { makeMcpClientHarness } from "#services/mcp/client/testing/harness";
import {
  FIXTURE_ORGANIZATION_ID,
  fixtureConnectorRow,
  fixtureSnapshotTool,
  mcpClientPrismaLayer,
} from "#services/mcp/client/testing/prisma";
import { FIXTURE_TOOL_NAMES, v2FixtureHandler } from "#services/mcp/client/testing/servers";
import { reintersectCallFetch } from "./callToken";
import { McpAppClients } from "./client";
import { clientConnectorOf } from "./connector";
import { completedOutputOf } from "./results";

const SIGNED_HOST = "signed.fixture.test";

const MCP_URL = `https://${SIGNED_HOST}/mcp`;

const MEMBER = "member_1";

const CONVERSATION = "conversation_1";

const INSTALL = {
  id: "install_1",
  appId: "app_1",
  organizationId: FIXTURE_ORGANIZATION_ID,
  scopes: ["conversations:read", "memories:read"],
};

const signedConnector = fixtureConnectorRow({
  id: "connector_signed",
  url: MCP_URL,
  appId: INSTALL.appId,
  registrationMode: "ReintersectAuth",
});

const HeaderSchema = Schema.parseJson(
  Schema.Struct({ alg: Schema.String, typ: Schema.String, kid: Schema.String }),
);

const headerOf = (token: string) =>
  Schema.decodeUnknownSync(HeaderSchema)(
    Buffer.from(token.split(".")[0] ?? "", "base64url").toString("utf8"),
  );

const searchAsAgent = Effect.flatMap(McpAppClients, (clients) =>
  Effect.flatMap(clients.session({ agentConversationId: CONVERSATION }), (session) =>
    session.callTool({
      connectorId: signedConnector.id,
      memberId: MEMBER,
      tool: fixtureSnapshotTool({ name: FIXTURE_TOOL_NAMES.search }),
      arguments: { query: "bug" },
    }),
  ),
).pipe(Effect.scoped, Effect.map(completedOutputOf));

describe("Reintersect-signed MCP connectors", () => {
  it.live("sends a per-call token for the member and agent to the exact MCP URL", () => {
    const harness = makeMcpClientHarness({
      connectors: [signedConnector],
      connections: [],
      installs: [INSTALL],
      hosts: { [SIGNED_HOST]: { handle: v2FixtureHandler() } },
    });

    return Effect.gen(function* () {
      const issuer = yield* AppTokenIssuer;

      const output = yield* searchAsAgent.pipe(Effect.provide(harness.layer));

      const tokens = Array.filterMap(harness.requests(), ({ token }) => Option.fromNullable(token));
      const verified = yield* Effect.forEach(tokens, (token) =>
        issuer.verifyCallToken({ token, audience: MCP_URL }),
      );

      expect(output.text).toBe("results for bug");
      expect(tokens).toHaveLength(harness.requests().length);
      expect(new Set(tokens).size).toBe(tokens.length);
      expect(Array.map(tokens, headerOf)).toEqual(
        Array.map(tokens, () => ({ alg: "ES256", typ: "rei-call+jwt", kid: "mcp-call-test" })),
      );
      expect(verified[0]).toMatchObject({
        appId: INSTALL.appId,
        installId: INSTALL.id,
        workspaceId: FIXTURE_ORGANIZATION_ID,
        memberId: MEMBER,
        scopes: INSTALL.scopes,
        agentConversationId: Option.some(CONVERSATION),
      });
    }).pipe(Effect.provide(McpCallTokenIssuerTestLayer));
  });

  it.live("refuses a signed connector whose app is not installed", () => {
    const harness = makeMcpClientHarness({
      connectors: [signedConnector],
      connections: [],
      hosts: { [SIGNED_HOST]: { handle: v2FixtureHandler() } },
    });

    return Effect.gen(function* () {
      const error = yield* searchAsAgent.pipe(Effect.flip, Effect.provide(harness.layer));

      expect(error).toMatchObject({
        _tag: "McpConnectorUnavailableError",
        connectorId: signedConnector.id,
        reason: "NotInstalled",
      });
      expect(harness.requests()).toEqual([]);
    });
  });

  it.effect("never sends the token to another URL, even on the same origin", () =>
    Effect.gen(function* () {
      const sent: Array<{ readonly url: string; readonly authorization: string | null }> = [];
      const recording: FetchLike = (input, init) => {
        sent.push({
          url: String(input),
          authorization: new Headers(init?.headers).get("authorization"),
        });

        return Promise.resolve(new Response(null, { status: 204 }));
      };

      const signedFetch = yield* reintersectCallFetch({
        connector: clientConnectorOf(signedConnector),
        memberId: MEMBER,
        agentConversationId: Option.none(),
        fetch: recording,
      });

      yield* Effect.promise(() => signedFetch(new URL(MCP_URL), { method: "POST" }));
      yield* Effect.promise(() =>
        signedFetch(`https://${SIGNED_HOST}/elsewhere`, {
          headers: { authorization: "Bearer leaked" },
        }),
      );
      yield* Effect.promise(() => signedFetch("https://other.fixture.test/mcp", {}));

      expect(sent.map(({ url }) => url)).toEqual([
        MCP_URL,
        `https://${SIGNED_HOST}/elsewhere`,
        "https://other.fixture.test/mcp",
      ]);
      expect(sent[0]?.authorization).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/u);
      expect(sent.slice(1).map(({ authorization }) => authorization)).toEqual([null, null]);
    }).pipe(
      Effect.provide(
        Layer.mergeAll(
          mcpClientPrismaLayer([signedConnector], [INSTALL]),
          McpCallTokenIssuerTestLayer,
        ),
      ),
    ),
  );
});
