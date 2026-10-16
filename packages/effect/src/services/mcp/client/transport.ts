import type { AuthProvider, FetchLike, PriorDiscovery } from "@modelcontextprotocol/client";
import type { McpClientConnector, McpNegotiation } from "./types";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { Duration, Effect, Match, Option } from "effect";
import { boundedFetch } from "./bounded";
import {
  MCP_CLIENT_NAME,
  MCP_CLIENT_VERSION,
  MCP_CONNECT_TIMEOUT,
  MCP_LIST_MAX_PAGES,
  MCP_RESPONSE_MAX_BYTES,
  MCP_VERSION_PROBE_TIMEOUT,
} from "./constants";
import { callMcpSdk } from "./failures";
import { withoutIdleTimeout } from "./idleTimeout";

const LEGACY_PRIOR: PriorDiscovery = { kind: "legacy" };

export interface ConnectMcpClientOptions {
  readonly connector: McpClientConnector;
  readonly authProvider: AuthProvider | undefined;
  readonly fetch: FetchLike;
  readonly negotiation: McpNegotiation;
}

const makeClient = () =>
  new Client(
    { name: MCP_CLIENT_NAME, version: MCP_CLIENT_VERSION },
    {
      capabilities: { elicitation: { form: {} } },
      versionNegotiation: {
        mode: "auto",
        probe: { timeoutMs: Duration.toMillis(MCP_VERSION_PROBE_TIMEOUT) },
      },
      inputRequired: { autoFulfill: false },
      listMaxPages: MCP_LIST_MAX_PAGES,
    },
  );

const closeClient = (client: Client) => Effect.tryPromise(() => client.close()).pipe(Effect.ignore);

const cachedPriorOf = (connector: McpClientConnector) =>
  Match.value(connector.era).pipe(
    Match.when("Legacy", () => Option.some(LEGACY_PRIOR)),
    Match.when("Modern", () =>
      Option.map(
        connector.discoverResult,
        (discover): PriorDiscovery => ({ kind: "modern", discover }),
      ),
    ),
    Match.exhaustive,
  );

const attemptConnect = Effect.fn("mcpClient.attemptConnect")(function* (
  options: ConnectMcpClientOptions,
  prior: Option.Option<PriorDiscovery>,
) {
  const { connector, authProvider, fetch } = options;

  const client = yield* Effect.acquireRelease(Effect.sync(makeClient), closeClient);
  const transport = new StreamableHTTPClientTransport(new URL(connector.url), {
    authProvider,
    fetch: boundedFetch({ fetch: withoutIdleTimeout(fetch), limitBytes: MCP_RESPONSE_MAX_BYTES }),
    onInsufficientScope: "throw",
  });

  yield* callMcpSdk(connector.id, (signal) =>
    client.connect(transport, {
      prior: Option.getOrUndefined(prior),
      signal,
      timeout: Duration.toMillis(MCP_CONNECT_TIMEOUT),
    }),
  );

  return client;
});

const settled = (client: Client) => ({ client, eraProvisional: false });

const negotiate = (options: ConnectMcpClientOptions) =>
  attemptConnect(options, Option.none()).pipe(
    Effect.map(settled),
    Effect.catchTag("McpUnsupportedProtocolVersionError", () =>
      attemptConnect(options, Option.some(LEGACY_PRIOR)).pipe(Effect.map(settled)),
    ),
    Effect.catchIf(
      (error) => error._tag === "McpTransportError" && error.reason === "Timeout",
      () =>
        attemptConnect(options, Option.some(LEGACY_PRIOR)).pipe(
          Effect.map((client) => ({ client, eraProvisional: true })),
        ),
    ),
  );

export const connectMcpClient = Effect.fn("mcpClient.connect")(function* (
  options: ConnectMcpClientOptions,
) {
  yield* Effect.annotateCurrentSpan("mcp.connector_id", options.connector.id);

  const cached =
    options.negotiation === "cached" ? cachedPriorOf(options.connector) : Option.none();

  const { client, eraProvisional } = yield* Option.match(cached, {
    onNone: () => negotiate(options),
    onSome: (prior) =>
      attemptConnect(options, Option.some(prior)).pipe(
        Effect.map(settled),
        Effect.catchTag("McpUnsupportedProtocolVersionError", () => negotiate(options)),
      ),
  });

  return {
    client,
    era: client.getProtocolEra() === "legacy" ? ("Legacy" as const) : ("Modern" as const),
    eraProvisional,
    discoverResult: Option.fromNullable(client.getDiscoverResult()),
  };
});

export type McpClientConnection = Effect.Effect.Success<ReturnType<typeof connectMcpClient>>;
