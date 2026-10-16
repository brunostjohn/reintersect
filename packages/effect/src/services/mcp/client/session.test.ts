import type { McpConnectorRow } from "./connector";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Option, Schema } from "effect";
import { makeMcpClientHarness } from "#services/mcp/client/testing/harness";
import { fixtureConnectorRow, fixtureSnapshotTool } from "#services/mcp/client/testing/prisma";
import {
  effectFixtureHandler,
  FIXTURE_TOOL_NAMES,
  v1FixtureHandler,
  v2FixtureHandler,
} from "#services/mcp/client/testing/servers";
import { McpAppClients } from "./client";
import { completedOutputOf } from "./results";
import { McpToolCompletedOutput } from "./schemas";

const V2_HOST = "v2.fixture.test";
const V1_HOST = "v1.fixture.test";
const EFFECT_HOST = "effect.fixture.test";

const MEMBER = "member_1";
const OTHER_MEMBER = "member_2";

const v2Connector = (overrides: Partial<McpConnectorRow> = {}) =>
  fixtureConnectorRow({ id: "connector_v2", url: `https://${V2_HOST}/mcp`, ...overrides });

const v1Connector = fixtureConnectorRow({ id: "connector_v1", url: `https://${V1_HOST}/mcp` });

const search = fixtureSnapshotTool({ name: FIXTURE_TOOL_NAMES.search });

const call = (
  connectorId: string,
  tool = search,
  args: Record<string, unknown> = { query: "bug" },
) =>
  Effect.flatMap(McpAppClients, (clients) =>
    Effect.flatMap(clients.session(), (session) =>
      session.callTool({ connectorId, memberId: MEMBER, tool, arguments: args }),
    ),
  ).pipe(Effect.scoped, Effect.map(completedOutputOf));

const methods = (requests: ReadonlyArray<{ readonly rpcMethod: string | undefined }>) =>
  Array.filterMap(requests, ({ rpcMethod }) => Option.fromNullable(rpcMethod));

describe("McpAppClients sessions", () => {
  it.live("negotiates the modern era with a v2 server and reuses one connection per member", () => {
    const harness = makeMcpClientHarness({
      connectors: [v2Connector()],
      connections: [
        { connectorId: "connector_v2", memberId: MEMBER, tokens: ["token-a"] },
        { connectorId: "connector_v2", memberId: OTHER_MEMBER, tokens: ["token-b"] },
      ],
      hosts: { [V2_HOST]: { handle: v2FixtureHandler() } },
    });

    return Effect.gen(function* () {
      const clients = yield* McpAppClients;

      const session = yield* clients.session();
      const listed = yield* session.listTools({ connectorId: "connector_v2", memberId: MEMBER });
      const first = yield* session.callTool({
        connectorId: "connector_v2",
        memberId: MEMBER,
        tool: search,
        arguments: { query: "bug" },
      });
      yield* session.callTool({
        connectorId: "connector_v2",
        memberId: OTHER_MEMBER,
        tool: search,
        arguments: { query: "crash" },
      });
      yield* session.callTool({
        connectorId: "connector_v2",
        memberId: MEMBER,
        tool: search,
        arguments: { query: "again" },
      });

      const searchTool = Array.findFirst(
        listed.tools,
        ({ name }) => name === FIXTURE_TOOL_NAMES.search,
      );
      const discovers = Array.filter(
        harness.requests(),
        ({ rpcMethod }) => rpcMethod === "server/discover",
      );

      expect(listed.era).toBe("Modern");
      expect(listed.eraProvisional).toBe(false);
      expect(Option.isSome(listed.discoverResult)).toBe(true);
      expect(Option.map(searchTool, ({ annotations }) => annotations?.readOnlyHint)).toEqual(
        Option.some(true),
      );
      expect(completedOutputOf(first)).toMatchObject({
        status: "completed",
        text: "results for bug",
      });
      expect(Array.map(discovers, ({ token }) => token)).toEqual(["token-a", "token-b"]);
    }).pipe(Effect.scoped, Effect.provide(harness.layer));
  });

  it.live("falls back to the legacy handshake for a v1 server", () => {
    const harness = makeMcpClientHarness({
      connectors: [v1Connector],
      connections: [{ connectorId: "connector_v1", memberId: MEMBER, tokens: ["token-a"] }],
      hosts: { [V1_HOST]: { handle: v1FixtureHandler() } },
    });

    return Effect.gen(function* () {
      const clients = yield* McpAppClients;

      const session = yield* clients.session({ negotiation: "fresh" });
      const listed = yield* session.listTools({ connectorId: "connector_v1", memberId: MEMBER });
      const output = yield* call("connector_v1");

      expect(listed.era).toBe("Legacy");
      expect(listed.eraProvisional).toBe(false);
      expect(Option.isNone(listed.discoverResult)).toBe(true);
      expect(Array.map(listed.tools, ({ name }) => name)).toEqual([
        FIXTURE_TOOL_NAMES.search,
        FIXTURE_TOOL_NAMES.create,
      ]);
      expect(output.text).toBe("results for bug");
      expect(methods(harness.requests()).slice(0, 2)).toEqual(["server/discover", "initialize"]);
    }).pipe(Effect.scoped, Effect.provide(harness.layer));
  });

  it.live(
    "falls back to a legacy session when an Effect McpServer ignores the discovery probe",
    () =>
      Effect.gen(function* () {
        const handle = yield* effectFixtureHandler;
        const harness = makeMcpClientHarness({
          connectors: [
            fixtureConnectorRow({ id: "connector_effect", url: `https://${EFFECT_HOST}/mcp` }),
          ],
          connections: [{ connectorId: "connector_effect", memberId: MEMBER, tokens: ["token-a"] }],
          hosts: { [EFFECT_HOST]: { handle } },
        });

        const listed = yield* Effect.flatMap(McpAppClients, (clients) =>
          Effect.flatMap(clients.session({ negotiation: "fresh" }), (session) =>
            session.listTools({ connectorId: "connector_effect", memberId: MEMBER }),
          ),
        ).pipe(Effect.scoped, Effect.provide(harness.layer));
        const output = yield* call("connector_effect").pipe(Effect.provide(harness.layer));

        expect(listed.era).toBe("Legacy");
        expect(listed.eraProvisional).toBe(true);
        expect(
          Array.findFirst(listed.tools, ({ name }) => name === FIXTURE_TOOL_NAMES.search).pipe(
            Option.map(({ annotations }) => annotations?.readOnlyHint),
          ),
        ).toEqual(Option.some(true));
        expect(output.text).toContain("results for bug");
      }).pipe(Effect.scoped),
    20_000,
  );

  it.live("connects from a cached era verdict without probing", () =>
    Effect.gen(function* () {
      const handle = yield* effectFixtureHandler;
      const harness = makeMcpClientHarness({
        connectors: [
          fixtureConnectorRow({
            id: "connector_effect",
            url: `https://${EFFECT_HOST}/mcp`,
            era: "Legacy",
          }),
        ],
        connections: [{ connectorId: "connector_effect", memberId: MEMBER, tokens: ["token-a"] }],
        hosts: { [EFFECT_HOST]: { handle } },
      });

      const output = yield* call("connector_effect").pipe(Effect.provide(harness.layer));

      expect(output.text).toContain("results for bug");
      expect(methods(harness.requests())).not.toContain("server/discover");
    }).pipe(Effect.scoped),
  );

  it.live("adopts a cached modern discovery result with zero round trips", () => {
    const probe = makeMcpClientHarness({
      connectors: [v2Connector()],
      connections: [{ connectorId: "connector_v2", memberId: MEMBER, tokens: ["token-a"] }],
      hosts: { [V2_HOST]: { handle: v2FixtureHandler() } },
    });

    return Effect.gen(function* () {
      const listed = yield* Effect.flatMap(McpAppClients, (clients) =>
        Effect.flatMap(clients.session(), (session) =>
          session.listTools({ connectorId: "connector_v2", memberId: MEMBER }),
        ),
      ).pipe(Effect.scoped, Effect.provide(probe.layer));
      const cached = makeMcpClientHarness({
        connectors: [v2Connector({ discoverResult: Option.getOrNull(listed.discoverResult) })],
        connections: [{ connectorId: "connector_v2", memberId: MEMBER, tokens: ["token-a"] }],
        hosts: { [V2_HOST]: { handle: v2FixtureHandler() } },
      });

      yield* call("connector_v2").pipe(Effect.provide(cached.layer));

      expect(methods(cached.requests())).toEqual(["tools/call"]);
    });
  });

  it.live("refreshes the member token once after a 401 and retries", () => {
    const harness = makeMcpClientHarness({
      connectors: [v2Connector()],
      connections: [
        { connectorId: "connector_v2", memberId: MEMBER, tokens: ["expired", "fresh"] },
      ],
      hosts: { [V2_HOST]: { handle: v2FixtureHandler(), rejectedTokens: ["expired"] } },
    });

    return Effect.gen(function* () {
      const output = yield* call("connector_v2");

      expect(output.text).toBe("results for bug");
      expect(harness.refreshes()).toHaveLength(1);
      expect(Array.last(harness.requests()).pipe(Option.map(({ token }) => token))).toEqual(
        Option.some("fresh"),
      );
    }).pipe(Effect.provide(harness.layer));
  });

  it.live("reports unauthorized members as typed errors", () => {
    const harness = makeMcpClientHarness({
      connectors: [v2Connector()],
      connections: [
        { connectorId: "connector_v2", memberId: MEMBER, tokens: ["revoked", "still-revoked"] },
      ],
      hosts: {
        [V2_HOST]: { handle: v2FixtureHandler(), rejectedTokens: ["revoked", "still-revoked"] },
      },
    });

    return Effect.gen(function* () {
      const rejected = yield* call("connector_v2").pipe(Effect.flip);
      const notConnected = yield* Effect.flatMap(McpAppClients, (clients) =>
        Effect.flatMap(clients.session(), (session) =>
          session.callTool({
            connectorId: "connector_v2",
            memberId: OTHER_MEMBER,
            tool: search,
            arguments: {},
          }),
        ),
      ).pipe(Effect.scoped, Effect.flip);

      expect(rejected).toMatchObject({
        _tag: "McpUnauthorizedError",
        connectorId: "connector_v2",
        reason: "Rejected",
      });
      expect(notConnected).toMatchObject({ _tag: "McpUnauthorizedError", reason: "NotConnected" });
    }).pipe(Effect.provide(harness.layer));
  });

  it.live("turns an insufficient_scope challenge into a step-up error", () => {
    const harness = makeMcpClientHarness({
      connectors: [v2Connector()],
      connections: [{ connectorId: "connector_v2", memberId: MEMBER, tokens: ["token-a"] }],
      hosts: {
        [V2_HOST]: {
          handle: v2FixtureHandler(),
          scopedTools: { [FIXTURE_TOOL_NAMES.create]: "issues:write" },
        },
      },
    });

    return Effect.gen(function* () {
      const error = yield* call(
        "connector_v2",
        fixtureSnapshotTool({ name: FIXTURE_TOOL_NAMES.create }),
        { title: "Bug" },
      ).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "McpInsufficientScopeError",
        connectorId: "connector_v2",
        requiredScope: "issues:write",
      });
    }).pipe(Effect.provide(harness.layer));
  });

  it.live("maps unknown tools on v1 and v2 servers to McpToolNotFoundError", () => {
    const harness = makeMcpClientHarness({
      connectors: [v2Connector(), v1Connector],
      connections: [
        { connectorId: "connector_v2", memberId: MEMBER, tokens: ["token-a"] },
        { connectorId: "connector_v1", memberId: MEMBER, tokens: ["token-a"] },
      ],
      hosts: {
        [V2_HOST]: { handle: v2FixtureHandler() },
        [V1_HOST]: { handle: v1FixtureHandler() },
      },
    });
    const missing = fixtureSnapshotTool({ name: "missing_tool" });

    return Effect.gen(function* () {
      const fromV2 = yield* call("connector_v2", missing, {}).pipe(Effect.flip);
      const fromV1 = yield* call("connector_v1", missing, {}).pipe(Effect.flip);

      expect(fromV2).toMatchObject({ _tag: "McpToolNotFoundError", tool: "missing_tool" });
      expect(fromV1).toMatchObject({ _tag: "McpToolNotFoundError", tool: "missing_tool" });
    }).pipe(Effect.provide(harness.layer));
  });

  it.live("surfaces input requests in manual mode and completes on retry", () => {
    const harness = makeMcpClientHarness({
      connectors: [v2Connector()],
      connections: [{ connectorId: "connector_v2", memberId: MEMBER, tokens: ["token-a"] }],
      hosts: { [V2_HOST]: { handle: v2FixtureHandler() } },
    });
    const confirm = fixtureSnapshotTool({ name: FIXTURE_TOOL_NAMES.confirm });

    return Effect.gen(function* () {
      const clients = yield* McpAppClients;

      const session = yield* clients.session();
      const required = yield* session
        .callTool({ connectorId: "connector_v2", memberId: MEMBER, tool: confirm, arguments: {} })
        .pipe(Effect.flip);
      const retried = yield* session.callTool({
        connectorId: "connector_v2",
        memberId: MEMBER,
        tool: confirm,
        arguments: {},
        inputResponses: { confirm: { action: "accept", content: { confirm: true } } },
      });

      expect(required).toMatchObject({
        _tag: "McpInputRequiredError",
        tool: FIXTURE_TOOL_NAMES.confirm,
        requests: [
          {
            key: "confirm",
            method: "elicitation/create",
            mode: "form",
            message: "Deploy now?",
          },
        ],
      });
      expect(Schema.is(McpToolCompletedOutput)(completedOutputOf(retried))).toBe(true);
      expect(completedOutputOf(retried).text).toBe("deployed");
    }).pipe(Effect.scoped, Effect.provide(harness.layer));
  });

  it.live("refuses responses over the size limit and disabled connectors", () => {
    const harness = makeMcpClientHarness({
      connectors: [v2Connector(), v2Connector({ id: "connector_disabled", status: "Disabled" })],
      connections: [
        { connectorId: "connector_v2", memberId: MEMBER, tokens: ["token-a"] },
        { connectorId: "connector_disabled", memberId: MEMBER, tokens: ["token-a"] },
      ],
      hosts: { [V2_HOST]: { handle: v2FixtureHandler() } },
    });

    return Effect.gen(function* () {
      const oversized = yield* call(
        "connector_v2",
        fixtureSnapshotTool({ name: FIXTURE_TOOL_NAMES.report }),
        {},
      ).pipe(Effect.flip);
      const disabled = yield* call("connector_disabled").pipe(Effect.flip);

      expect(oversized).toMatchObject({ _tag: "McpTransportError", reason: "TooLarge" });
      expect(disabled).toMatchObject({
        _tag: "McpConnectorUnavailableError",
        reason: "Disabled",
      });
    }).pipe(Effect.provide(harness.layer));
  });
});
