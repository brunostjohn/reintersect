import type { ConnectorExecuteEnvelope } from "@reintersect/database/agentTranscript";
import type {
  ComposioExecution,
  ComposioRawResponse,
  ComposioToolRef,
  ConnectedToolRef,
  McpToolInvocation,
  McpToolOutput,
} from "@reintersect/effect/services";
import type { ExecuteConnectorToolsOptions } from "./executeTypes";
import type { ConnectedToolsTurn } from "./toolsTypes";
import { KeyValueStore } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  AnalyticsService,
  Composio,
  ComposioExecuteClient,
  ConnectedToolCatalogUnavailableError,
  ConnectedToolExecuteCatalog,
  ConnectedToolNotFoundError,
  ConnectorCatalogComposio,
  GITHUB_MUTATION_REJECTION,
  isWriteItem,
  McpAppClients,
  RedisClientService,
  resolveMcpInputRequest,
} from "@reintersect/effect/services";
import { untrustedContent, untrustedContentText } from "@reintersect/effect/utils";
import {
  Array,
  Chunk,
  Deferred,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Option,
  Queue,
  Ref,
  Schema,
  Stream,
  TestClock,
} from "effect";
import { beforeEach, vi } from "vitest";
import { UNATTENDED_APPROVAL_MESSAGE } from "#ai/approvals/index";
import { executeConnectorTools } from "./execute";
import { READ_ONLY_REFUSAL_MESSAGE } from "./executeConstants";
import { ITEM_OUTPUT_MAX_CHARS } from "./executeTruncation";
import { executeConnectedTools } from "./toolsExecute";
import { executeModelOutput } from "./toolsModelOutput";

const mcp = vi.hoisted(() => ({ tools: [] as Array<unknown> }));

vi.mock("@reintersect/effect/services", async (importOriginal) => {
  const original = await importOriginal<typeof import("@reintersect/effect/services")>();
  const effect = await import("effect");

  return {
    ...original,
    clientConnectorOf: (row: unknown) => row,
    makeMcpAgentTools: () => effect.Effect.succeed(mcp.tools),
    readToolkitMetadata: () => effect.Effect.succeed({ name: "Linear" }),
    readComposioConnections: () =>
      effect.Effect.succeed(
        new Map([
          [
            "linear",
            {
              toolkit: "linear",
              authType: "user",
              personalAccountId: effect.Option.some("ca_linear_member"),
              workspaceAccountId: effect.Option.none(),
            },
          ],
          [
            "github",
            {
              toolkit: "github",
              authType: "workspace",
              personalAccountId: effect.Option.none(),
              workspaceAccountId: effect.Option.some("ca_github_workspace"),
            },
          ],
        ]),
      ),
  };
});

const composioRef = (slug: string, toolkit: string, readOnly: boolean): ComposioToolRef => ({
  source: "composio",
  slug,
  toolkit,
  version: "20261001_00",
  readOnly,
  destructive: false,
  noAuth: false,
  inputSchema: {},
});

const MCP_SLUG = "mcp_linear__create_issue";

const UNCHECKED_SLUG = "LINEAR_UNCHECKED_TOOL";

const webRef = (slug: string): ConnectedToolRef => ({
  ...composioRef(slug, "composio_search", false),
  noAuth: true,
});

const REFS: Readonly<Record<string, ConnectedToolRef>> = {
  COMPOSIO_SEARCH_WEB: webRef("COMPOSIO_SEARCH_WEB"),
  COMPOSIO_SEARCH_FETCH_URL_CONTENT: webRef("COMPOSIO_SEARCH_FETCH_URL_CONTENT"),
  COMPOSIO_SEARCH_TRENDS: webRef("COMPOSIO_SEARCH_TRENDS"),
  LINEAR_LIST_ISSUES: composioRef("LINEAR_LIST_ISSUES", "linear", true),
  LINEAR_CREATE_ISSUE: composioRef("LINEAR_CREATE_ISSUE", "linear", false),
  GITHUB_LIST_ISSUES: composioRef("GITHUB_LIST_ISSUES", "github", true),
  GITHUB_MERGE_A_PULL_REQUEST: composioRef("GITHUB_MERGE_A_PULL_REQUEST", "github", false),
  [MCP_SLUG]: {
    source: "mcp",
    slug: MCP_SLUG,
    connectorId: "connector-linear",
    connectorName: "Linear",
    toolName: "create_issue",
    readOnly: false,
    destructive: false,
    requiresApproval: false,
    inputSchema: {},
  },
};

const OK: ComposioRawResponse = { successful: true, data: { issues: [] }, error: null };

const COMPLETED: McpToolOutput = {
  status: "completed",
  isError: false,
  text: "Created ENG-12",
  truncated: false,
};

const INPUT_REQUIRED: McpToolOutput = {
  status: "input-required",
  connectorId: "connector-linear",
  requests: [
    {
      key: "details",
      method: "elicitation/create",
      mode: "form",
      message: "Which project?",
      requestedSchema: {
        type: "object",
        properties: { project: { type: "string", enum: ["web", "api"] } },
        required: ["project"],
      },
    },
  ],
  requestState: "state-1",
};

const LONG_TEXT = "x".repeat(100_000);

const LONG_DATA = { body: LONG_TEXT };

const MARKUP_TEXT = "<b>Q3 &amp; Q4</b> ".repeat(8000);

const TURN: ConnectedToolsTurn = {
  actor: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
  agentKind: "reintersect",
  conversationId: Option.some("chat-1"),
  codingToolsActive: false,
  host: "agent",
  mode: "attended",
  personalConnections: true,
  mcpConnectors: true,
};

const OPTIONS: ExecuteConnectorToolsOptions = {
  actor: { memberId: "member-1", orgId: "org-1", userId: "user-1" },
  mode: "attended",
  agentKind: "reintersect",
  conversationId: "chat-1",
  toolCallId: "call-1",
  items: [],
  codingToolsActive: false,
};

const item = (tool_slug: string, args: Record<string, unknown> = {}) => ({
  tool_slug,
  arguments: args,
});

interface HarnessOptions {
  readonly composio?: (execution: ComposioExecution) => Effect.Effect<ComposioRawResponse>;
  readonly mcpOutputs?: ReadonlyArray<McpToolOutput>;
  readonly mcpApproval?: boolean;
}

const makeHarness = ({
  composio = () => Effect.succeed(OK),
  mcpOutputs = [COMPLETED],
  mcpApproval = false,
}: HarnessOptions) =>
  Effect.gen(function* () {
    const executed = yield* Ref.make<ReadonlyArray<ComposioExecution>>([]);
    const mcpCalls = yield* Ref.make<ReadonlyArray<McpToolInvocation>>([]);
    const removed = yield* Ref.make<ReadonlyArray<string>>([]);
    const captured = yield* Ref.make<ReadonlyArray<readonly [string, unknown]>>([]);
    const store = yield* Ref.make(new Map<string, string>());
    const wake = yield* Deferred.make<void>();

    mcp.tools = [
      {
        key: MCP_SLUG,
        connectorId: "connector-linear",
        connectorName: "Linear",
        toolName: "create_issue",
        annotations: { readOnly: false, destructive: false, idempotent: false, openWorld: true },
        approval: mcpApproval
          ? Option.some(() =>
              Effect.succeed({
                appName: "Linear",
                connectorId: "connector-linear",
                toolTitle: "create_issue",
                summary: "Create an issue",
                arguments: [],
                destructive: false,
              }),
            )
          : Option.none(),
        call: (invocation: McpToolInvocation) =>
          Ref.getAndUpdate(mcpCalls, (all) => [...all, invocation]).pipe(
            Effect.map(
              (previous) =>
                mcpOutputs[Math.min(previous.length, mcpOutputs.length - 1)] ?? COMPLETED,
            ),
          ),
      },
    ];

    const redis = {
      get: (key: string) => Effect.map(Ref.get(store), (values) => values.get(key) ?? null),
      set: (key: string, value: string) =>
        Ref.update(store, (values) => new Map(values).set(key, value)).pipe(Effect.as(true)),
      setIfAbsent: (key: string, value: string) =>
        Ref.modify(store, (values) =>
          values.has(key) ? [false, values] : [true, new Map(values).set(key, value)],
        ),
      oneShot: (id: string) => ({
        id,
        await: Deferred.await(wake),
        send: Deferred.succeed(wake, undefined),
      }),
    };
    const catalog = {
      resolve: (slug: string) =>
        slug === UNCHECKED_SLUG
          ? Effect.fail(
              new ConnectedToolCatalogUnavailableError({
                dependency: "search-index",
                message: "Tool search is unavailable right now.",
              }),
            )
          : Option.match(Option.fromNullable(REFS[slug]), {
              onNone: () =>
                Effect.fail(
                  new ConnectedToolNotFoundError({ slug, didYouMean: ["LINEAR_GET_ISSUE"] }),
                ),
              onSome: Effect.succeed,
            }),
      suggest: () => Effect.succeed(["mcp_linear__search_issues"]),
      removeTool: (ref: ConnectedToolRef) => Ref.update(removed, (all) => [...all, ref.slug]),
      updateToolVersion: () => Effect.void,
      recordConnectionFailure: () => Effect.void,
    };
    const client = ComposioExecuteClient.make({
      execute: (execution) =>
        Ref.update(executed, (all) => [...all, execution]).pipe(
          Effect.zipRight(composio(execution)),
        ),
      currentVersion: () => Effect.succeedNone,
    });
    const analytics = {
      forSubject: () => ({
        capture: (name: string, properties: unknown) =>
          Ref.update(captured, (events) => [...events, [name, properties] as const]),
      }),
    };

    return {
      executed,
      mcpCalls,
      removed,
      captured,
      wake,
      layer: Layer.mergeAll(
        Layer.succeed(PrismaService, {
          mcpConnector: {
            findFirst: () =>
              Effect.succeed({ id: "connector-linear", name: "Linear", slug: "linear" }),
          },
        } as never),
        Layer.succeed(McpAppClients, { session: () => Effect.succeed({}) } as never),
        Layer.succeed(ConnectorCatalogComposio, {} as never),
        Layer.succeed(Composio, {} as never),
        Layer.succeed(KeyValueStore.KeyValueStore, {} as never),
        Layer.succeed(RedisClientService, redis as never),
        Layer.succeed(AnalyticsService, analytics as never),
        Layer.succeed(ComposioExecuteClient, client),
        Layer.succeed(ConnectedToolExecuteCatalog, catalog),
      ),
    };
  });

const collect = (options: ExecuteConnectorToolsOptions) =>
  executeConnectorTools(options).pipe(Stream.runCollect, Effect.map(Chunk.toReadonlyArray));

const startCollecting = (options: ExecuteConnectorToolsOptions) =>
  Effect.gen(function* () {
    const envelopes = yield* Queue.unbounded<ConnectorExecuteEnvelope>();
    const fiber = yield* executeConnectorTools(options).pipe(
      Stream.runForEach((envelope) => Queue.offer(envelopes, envelope)),
      Effect.fork,
    );

    return { envelopes, fiber };
  });

const drain = (envelopes: Queue.Queue<ConnectorExecuteEnvelope>) =>
  Queue.takeAll(envelopes).pipe(Effect.map(Chunk.toReadonlyArray));

const finalOf = (envelopes: ReadonlyArray<ConnectorExecuteEnvelope>) =>
  Option.getOrThrow(Array.last(envelopes));

const statusesOf = (envelope: ConnectorExecuteEnvelope) =>
  Array.map(envelope.data.results, ({ status }) => status);

beforeEach(() => {
  mcp.tools = [];
});

describe("executeConnectorTools", () => {
  it.effect("refuses MCP items when the workspace's MCP connectors are off", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const final = finalOf(
        yield* collect({
          ...OPTIONS,
          mcpConnectors: false,
          items: [item("LINEAR_LIST_ISSUES"), item(MCP_SLUG, { title: "Fix" })],
        }).pipe(Effect.provide(harness.layer)),
      );

      expect(final.data.results).toEqual([
        expect.objectContaining({ index: 0, source: "composio", status: "succeeded" }),
        expect.objectContaining({
          index: 1,
          tool_slug: MCP_SLUG,
          status: "failed",
          error: "This tool isn't available in this workspace.",
        }),
      ]);
      expect(yield* Ref.get(harness.mcpCalls)).toEqual([]);
      expect(yield* Ref.get(harness.executed)).toHaveLength(1);
    }),
  );

  it.effect("runs a mixed batch of personal, workspace and MCP items", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const envelopes = yield* collect({
        ...OPTIONS,
        items: [
          item("LINEAR_LIST_ISSUES"),
          item("GITHUB_LIST_ISSUES"),
          item(MCP_SLUG, { title: "Fix" }),
        ],
      }).pipe(Effect.provide(harness.layer));
      const final = finalOf(envelopes);

      expect(final.successful).toBe(true);
      expect(final.data.results).toEqual([
        expect.objectContaining({
          index: 0,
          source: "composio",
          toolkit: "linear",
          toolkitName: "Linear",
          status: "succeeded",
        }),
        expect.objectContaining({
          index: 1,
          source: "composio",
          toolkit: "github",
          status: "succeeded",
        }),
        expect.objectContaining({
          index: 2,
          source: "mcp",
          toolkit: "linear",
          toolkitName: "Linear",
          connector: { id: "connector-linear", name: "Linear" },
          status: "succeeded",
          response: { successful: true, data: { text: "Created ENG-12" }, error: null },
        }),
      ]);
      const executed = yield* Ref.get(harness.executed);

      expect(executed).toHaveLength(2);
      expect(executed).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            slug: "LINEAR_LIST_ISSUES",
            userId: "member-1",
            connectedAccountId: Option.some("ca_linear_member"),
          }),
          expect.objectContaining({
            slug: "GITHUB_LIST_ISSUES",
            userId: "workspace-org-1",
            connectedAccountId: Option.some("ca_github_workspace"),
          }),
        ]),
      );
      expect(yield* Ref.get(harness.mcpCalls)).toEqual([
        { arguments: { title: "Fix" }, timeout: Duration.minutes(15) },
      ]);
    }),
  );

  it.effect(
    "times out after 15 minutes, keeps the finished items and says a write may have run",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeHarness({
          composio: ({ slug }) =>
            slug === "LINEAR_LIST_ISSUES" ? Effect.succeed(OK) : Effect.never,
        });

        yield* Effect.gen(function* () {
          const { envelopes, fiber } = yield* startCollecting({
            ...OPTIONS,
            items: [
              item("LINEAR_LIST_ISSUES"),
              item("LINEAR_CREATE_ISSUE"),
              item("GITHUB_LIST_ISSUES"),
            ],
          });

          yield* TestClock.adjust(Duration.millis(200));

          const waiting = finalOf(yield* drain(envelopes));

          expect(statusesOf(waiting)).toEqual(["succeeded", "running", "running"]);

          yield* TestClock.adjust(Duration.minutes(15));
          yield* Fiber.join(fiber);

          const final = finalOf(yield* drain(envelopes));

          expect(final.successful).toBe(false);
          expect(final.data.results).toEqual([
            expect.objectContaining({ status: "succeeded" }),
            expect.objectContaining({
              status: "timed-out",
              error:
                "This didn't finish within 15 minutes, so it may still have gone through. Check Linear before trying again.",
            }),
            expect.objectContaining({
              status: "timed-out",
              error: "This timed out after 15 minutes.",
            }),
          ]);
          expect((yield* Ref.get(harness.executed)).length).toBe(3);
        }).pipe(Effect.provide(harness.layer));
      }),
  );

  it.effect("answers a stale slug with did_you_mean instead of failing the call", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const final = finalOf(
        yield* collect({
          ...OPTIONS,
          items: [item("LINEAR_LIST_ISSUE"), item("LINEAR_LIST_ISSUES")],
        }).pipe(Effect.provide(harness.layer)),
      );

      expect(final.data.results[0]).toEqual({
        index: 0,
        tool_slug: "LINEAR_LIST_ISSUE",
        source: "composio",
        toolkit: "linear",
        toolkitName: "linear",
        status: "failed",
        response: {
          successful: false,
          data: { did_you_mean: ["LINEAR_GET_ISSUE"] },
          error: "This tool no longer exists. Retrying won't help. Did you mean LINEAR_GET_ISSUE?",
        },
        error: "This tool no longer exists. Retrying won't help. Did you mean LINEAR_GET_ISSUE?",
      });
      expect(final.data.results[1]).toMatchObject({ status: "succeeded" });
    }),
  );

  it.effect("says a Reintersect service didn't answer when the catalog can't check a tool", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const final = finalOf(
        yield* collect({ ...OPTIONS, items: [item(UNCHECKED_SLUG)] }).pipe(
          Effect.provide(harness.layer),
        ),
      );

      expect(final.data.results[0]).toMatchObject({
        status: "failed",
        error:
          "Couldn't run this tool because a Reintersect service didn't answer. Retrying may help.",
      });
    }),
  );

  it.effect(
    "runs only reads in a read-only turn and refuses writes, missing and unchecked tools",
    () =>
      Effect.gen(function* () {
        const harness = yield* makeHarness({});

        const final = finalOf(
          yield* collect({
            ...OPTIONS,
            mode: "unattended",
            agentKind: "circle_agent",
            conversationId: undefined,
            readOnly: true,
            items: [
              item("LINEAR_LIST_ISSUES"),
              item("LINEAR_CREATE_ISSUE", { title: "Fix" }),
              item(MCP_SLUG, { title: "Fix" }),
              item("LINEAR_LIST_ISSUE"),
              item(UNCHECKED_SLUG),
            ],
          }).pipe(Effect.provide(harness.layer)),
        );

        expect(statusesOf(final)).toEqual(["succeeded", "failed", "failed", "failed", "failed"]);
        expect(Array.map(Array.drop(final.data.results, 1), ({ response }) => response)).toEqual(
          Array.replicate({ successful: false, data: null, error: READ_ONLY_REFUSAL_MESSAGE }, 4),
        );
        expect(Array.map(yield* Ref.get(harness.executed), ({ slug }) => slug)).toEqual([
          "LINEAR_LIST_ISSUES",
        ]);
        expect(yield* Ref.get(harness.mcpCalls)).toEqual([]);
        expect(yield* Ref.get(harness.removed)).toEqual([]);
      }),
  );

  it.effect("runs the known web reads in a read-only turn without a read-only tag", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const final = finalOf(
        yield* collect({
          ...OPTIONS,
          mode: "unattended",
          agentKind: "circle_agent",
          conversationId: undefined,
          readOnly: true,
          items: [
            item("COMPOSIO_SEARCH_WEB", { query: "postgres release" }),
            item("COMPOSIO_SEARCH_FETCH_URL_CONTENT", { url: "https://example.com" }),
            item("COMPOSIO_SEARCH_TRENDS", { query: "postgres" }),
          ],
        }).pipe(Effect.provide(harness.layer)),
      );

      expect(isWriteItem(webRef("COMPOSIO_SEARCH_WEB"))).toBe(false);
      expect(isWriteItem(webRef("COMPOSIO_SEARCH_TRENDS"))).toBe(true);
      expect(statusesOf(final)).toEqual(["succeeded", "succeeded", "failed"]);
      expect(final.data.results[2]).toMatchObject({ error: READ_ONLY_REFUSAL_MESSAGE });
      const executed = Array.map(yield* Ref.get(harness.executed), ({ slug }) => slug);

      expect(executed).toHaveLength(2);
      expect(executed).toEqual(
        expect.arrayContaining(["COMPOSIO_SEARCH_WEB", "COMPOSIO_SEARCH_FETCH_URL_CONTENT"]),
      );
    }),
  );

  it.effect("blocks GitHub mutations only while coding tools are active", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const guarded = finalOf(
        yield* collect({
          ...OPTIONS,
          codingToolsActive: true,
          items: [item("GITHUB_MERGE_A_PULL_REQUEST"), item("GITHUB_LIST_ISSUES")],
        }).pipe(Effect.provide(harness.layer)),
      );

      expect(statusesOf(guarded)).toEqual(["failed", "succeeded"]);
      expect(guarded.data.results[0]?.error).toBe(GITHUB_MUTATION_REJECTION);
      expect(Array.map(yield* Ref.get(harness.executed), ({ slug }) => slug)).toEqual([
        "GITHUB_LIST_ISSUES",
      ]);

      const allowed = finalOf(
        yield* collect({ ...OPTIONS, items: [item("GITHUB_MERGE_A_PULL_REQUEST")] }).pipe(
          Effect.provide(harness.layer),
        ),
      );

      expect(statusesOf(allowed)).toEqual(["succeeded"]);
    }),
  );

  it.effect("fails a gated MCP item in an unattended run without calling it", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ mcpApproval: true });

      const final = finalOf(
        yield* collect({
          ...OPTIONS,
          mode: "unattended",
          agentKind: "circle_agent",
          conversationId: undefined,
          items: [item(MCP_SLUG), item("LINEAR_LIST_ISSUES")],
        }).pipe(Effect.provide(harness.layer)),
      );

      expect(final.data.results[0]).toMatchObject({
        status: "failed",
        error: UNATTENDED_APPROVAL_MESSAGE,
      });
      expect(final.data.results[1]).toMatchObject({ status: "succeeded" });
      expect(yield* Ref.get(harness.mcpCalls)).toEqual([]);
    }),
  );

  it.effect("hands a missing MCP connection to createConnection for that item only", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        mcpOutputs: [
          {
            status: "connection-required",
            connectorId: "connector-linear",
            reason: "NotConnected",
          },
        ],
      });

      const final = finalOf(
        yield* collect({ ...OPTIONS, items: [item("LINEAR_LIST_ISSUES"), item(MCP_SLUG)] }).pipe(
          Effect.provide(harness.layer),
        ),
      );

      expect(final.data.results[1]).toMatchObject({
        status: "connection-required",
        connection: { connectorId: "connector-linear" },
      });
      expect(final.data.results[1]?.error).toContain(
        'Call createConnection with connectorId "connector-linear"',
      );

      const captured = yield* Ref.get(harness.captured);

      expect(Array.filter(captured, ([name]) => name === "mcp_tool_call_completed")).toEqual([
        [
          "mcp_tool_call_completed",
          expect.objectContaining({
            status: "connection-required",
            tool_call_id: "call-1",
            $insert_id: "mcp-tool-call-chat-1-call-1-1",
          }),
        ],
      ]);
    }),
  );

  it.effect("asks the member for MCP input on one item and finishes it with the answer", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ mcpOutputs: [INPUT_REQUIRED, COMPLETED] });

      yield* Effect.gen(function* () {
        const { envelopes, fiber } = yield* startCollecting({
          ...OPTIONS,
          items: [item(MCP_SLUG, { title: "Fix login" }), item("LINEAR_LIST_ISSUES")],
        });

        yield* TestClock.adjust(Duration.millis(200));

        const waiting = finalOf(yield* drain(envelopes));
        const [requested] = waiting.data.results;

        expect(statusesOf(waiting)).toEqual(["input-requested", "succeeded"]);
        expect(requested?.input).toMatchObject({
          status: "input-requested",
          connectorId: "connector-linear",
          connectorName: "Linear",
          toolTitle: "create_issue",
        });

        yield* resolveMcpInputRequest(requested?.input?.requestId ?? "", {
          _tag: "Answered",
          answers: { details: { project: "web" } },
        });
        yield* Deferred.succeed(harness.wake, undefined);
        yield* Fiber.join(fiber);

        const final = finalOf(yield* drain(envelopes));

        expect(statusesOf(final)).toEqual(["succeeded", "succeeded"]);
        expect(yield* Ref.get(harness.mcpCalls)).toEqual([
          { arguments: { title: "Fix login" }, timeout: Duration.minutes(15) },
          expect.objectContaining({
            inputResponses: { details: { action: "accept", content: { project: "web" } } },
            timeout: Duration.minutes(15),
          }),
        ]);
      }).pipe(Effect.provide(harness.layer));
    }),
  );

  it.effect("says an MCP tool the server removed no longer exists", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        mcpOutputs: [
          { status: "failed", connectorId: "connector-linear", reason: "tool-not-found" },
        ],
      });

      const final = finalOf(
        yield* collect({ ...OPTIONS, items: [item(MCP_SLUG)] }).pipe(Effect.provide(harness.layer)),
      );

      expect(final.data.results[0]).toMatchObject({
        status: "failed",
        error:
          "This tool no longer exists. Retrying won't help. Did you mean mcp_linear__search_issues?",
      });
    }),
  );

  it.effect("removes an MCP tool the connector no longer offers", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      mcp.tools = [];

      const final = finalOf(
        yield* collect({ ...OPTIONS, items: [item(MCP_SLUG)] }).pipe(Effect.provide(harness.layer)),
      );

      expect(final.data.results[0]?.error).toContain("This tool no longer exists.");
      expect(yield* Ref.get(harness.removed)).toEqual([MCP_SLUG]);
      expect(yield* Ref.get(harness.mcpCalls)).toEqual([]);
    }),
  );

  it.effect("caps a 100k-character result and keeps the whole one only in the final envelope", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        composio: () => Effect.succeed({ successful: true, data: LONG_DATA, error: null }),
        mcpOutputs: [{ status: "completed", isError: false, text: LONG_TEXT, truncated: false }],
      });

      const envelopes = yield* collect({
        ...OPTIONS,
        items: [item("LINEAR_LIST_ISSUES"), item(MCP_SLUG)],
      }).pipe(Effect.provide(harness.layer));
      const final = finalOf(envelopes);
      const [composio, mcpItem] = final.data.results;

      expect(composio?.truncated).toEqual({
        fullOutputId: "call-1:0",
        originalChars: JSON.stringify(LONG_DATA).length,
      });
      expect(mcpItem?.truncated).toEqual({
        fullOutputId: "call-1:1",
        originalChars: JSON.stringify({ text: LONG_TEXT }).length,
      });
      expect(composio?.response?.data).toMatchObject({ truncated: true });
      expect(mcpItem?.response?.data).toMatchObject({ truncated: true });
      expect(JSON.stringify(composio?.response?.data).length).toBeLessThan(
        ITEM_OUTPUT_MAX_CHARS * 1.1,
      );
      expect(JSON.stringify(mcpItem?.response?.data).length).toBeLessThan(
        ITEM_OUTPUT_MAX_CHARS * 1.1,
      );
      expect(final.fullOutputs).toEqual({ "call-1:0": LONG_DATA, "call-1:1": { text: LONG_TEXT } });
      expect(
        Array.every(Array.dropRight(envelopes, 1), ({ fullOutputs }) => fullOutputs === undefined),
      ).toBe(true);
    }),
  );

  it.effect("cuts a fenced MCP result before fencing, so the fence stays whole", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({
        mcpOutputs: [{ status: "completed", isError: false, text: MARKUP_TEXT, truncated: false }],
      });

      const finalFor = (host: ConnectedToolsTurn["host"]) =>
        executeConnectedTools({
          turn: { ...TURN, host },
          input: { tools: [item(MCP_SLUG)] },
          toolCallId: "call-1",
          abortSignal: undefined,
        }).pipe(
          Stream.runCollect,
          Effect.map((envelopes) => finalOf(Chunk.toReadonlyArray(envelopes))),
          Effect.provide(harness.layer),
        );

      const agentFinal = yield* finalFor("agent");
      const harnessFinal = yield* finalFor("harness");
      const { text: cut } = yield* Schema.decodeUnknown(Schema.Struct({ text: Schema.String }))(
        agentFinal.data.results[0]?.response?.data,
      );
      const modelEnvelope = JSON.parse(executeModelOutput({ output: agentFinal }).value);
      const fenced: string = modelEnvelope.data.results[0].response.data.text;

      expect(MARKUP_TEXT.startsWith(cut)).toBe(true);
      expect(cut.length).toBeLessThanOrEqual(ITEM_OUTPUT_MAX_CHARS);
      expect(cut.length).toBeGreaterThan(ITEM_OUTPUT_MAX_CHARS - 2000);
      expect(fenced).toBe(untrustedContent({ source: "Linear", text: cut }));
      expect(fenced.startsWith('<untrusted_content source="Linear">\n')).toBe(true);
      expect(fenced.endsWith("\n</untrusted_content>")).toBe(true);
      expect(fenced.match(/<\/?untrusted_content/gu)).toHaveLength(2);
      expect(untrustedContentText(fenced)).toBe(cut);
      expect(modelEnvelope).not.toHaveProperty("fullOutputs");
      expect(modelEnvelope.data.results[0].truncated).toEqual({
        originalChars: JSON.stringify({ text: MARKUP_TEXT }).length,
      });
      expect(agentFinal.fullOutputs).toEqual({ "call-1:0": { text: MARKUP_TEXT } });
      expect(agentFinal.data.results[0]?.truncated).toEqual({
        fullOutputId: "call-1:0",
        originalChars: JSON.stringify({ text: MARKUP_TEXT }).length,
      });
      expect(harnessFinal.data.results[0]?.truncated).toEqual({
        originalChars: JSON.stringify({ text: MARKUP_TEXT }).length,
      });
      expect(harnessFinal.data.results[0]?.response?.data).toEqual(
        modelEnvelope.data.results[0].response.data,
      );
      expect(harnessFinal).not.toHaveProperty("fullOutputs");
    }),
  );

  it.effect("rejects a call with more than 25 items before running anything", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({});

      const envelopes = yield* collect({
        ...OPTIONS,
        items: Array.makeBy(26, () => item("LINEAR_LIST_ISSUES")),
      }).pipe(Effect.provide(harness.layer));

      expect(envelopes).toEqual([
        {
          successful: false,
          error:
            "ExecuteConnectorTools runs 1 to 25 tools per call, and this call passed 26. Split it into smaller calls.",
          logId: null,
          data: { results: [] },
        },
      ]);
      expect(yield* Ref.get(harness.executed)).toEqual([]);
    }),
  );

  it.effect("stops waiting as soon as the member stops the turn", () =>
    Effect.gen(function* () {
      const harness = yield* makeHarness({ composio: () => Effect.never });
      const controller = yield* Effect.sync(() => new AbortController());

      yield* Effect.gen(function* () {
        const { fiber } = yield* startCollecting({
          ...OPTIONS,
          abortSignal: controller.signal,
          items: [item("LINEAR_CREATE_ISSUE")],
        });

        yield* TestClock.adjust(Duration.millis(200));

        controller.abort();

        expect(Exit.isFailure(yield* Fiber.await(fiber))).toBe(true);
      }).pipe(Effect.provide(harness.layer));
    }),
  );
});
