import type { JSONSchema7 } from "ai";
import type { McpToolFailureReason, McpToolOutput } from "./schemas";
import type { McpClientSession } from "./session";
import type { McpClientConnector, McpToolPolicy } from "./types";
import { jsonSchema, tool } from "ai";
import {
  Array,
  type Duration,
  Effect,
  Match,
  Option,
  Predicate,
  pipe,
  Record,
  Runtime,
  Schema,
} from "effect";
import { untrustedContent } from "#utils/untrustedContent";
import { MCP_APPROVAL_SUMMARY_MAX_CHARS } from "./constants";
import { usableToolPolicies } from "./policy";
import { completedOutputOf, modelInputSchema, modelOutputOf } from "./results";
import { McpJsonObjectSchema } from "./schemas";
import { mcpToolKey } from "./toolKey";

export interface McpToolInvocation {
  readonly arguments: unknown;
  readonly inputResponses?: Readonly<Record<string, unknown>>;
  readonly requestState?: string;
  readonly timeout?: Duration.Duration;
}

interface McpAgentToolOptions {
  readonly session: McpClientSession;
  readonly memberId: string;
  readonly connector: McpClientConnector;
  readonly policy: McpToolPolicy;
  readonly run: <A>(effect: Effect.Effect<A>, signal: AbortSignal | undefined) => Promise<A>;
}

export interface MakeMcpAgentToolsOptions {
  readonly session: McpClientSession;
  readonly memberId: string;
  readonly connectors: ReadonlyArray<McpClientConnector>;
}

const argumentsOf = (input: unknown) =>
  Schema.decodeUnknownOption(McpJsonObjectSchema)(input).pipe(Option.getOrElse(() => ({})));

const approvalValueOf = (value: unknown) =>
  Option.liftPredicate(value, Predicate.isString).pipe(
    Option.getOrElse(() => String(JSON.stringify(value))),
  );

const approvalSummaryOf =
  ({ connector, policy }: Pick<McpAgentToolOptions, "connector" | "policy">) =>
  (input: unknown) =>
    Effect.succeed({
      appName: connector.name,
      ...(connector.appId === null ? {} : { appId: connector.appId }),
      connectorId: connector.id,
      toolTitle: policy.tool.title ?? policy.tool.name,
      summary: (policy.tool.description ?? policy.tool.title ?? policy.tool.name).slice(
        0,
        MCP_APPROVAL_SUMMARY_MAX_CHARS,
      ),
      arguments: pipe(
        Record.toEntries(argumentsOf(input)),
        Array.map(([label, value]) => ({ label, value: approvalValueOf(value) })),
      ),
      destructive: policy.destructive,
    });

const failedOutput = (connectorId: string, reason: McpToolFailureReason) =>
  Effect.succeed<McpToolOutput>({ status: "failed", connectorId, reason });

const makeAgentTool = ({ session, memberId, connector, policy, run }: McpAgentToolOptions) => {
  const connectorId = connector.id;

  const invoke = ({ arguments: input, inputResponses, requestState, timeout }: McpToolInvocation) =>
    session
      .callTool({
        connectorId,
        memberId,
        tool: policy.tool,
        arguments: argumentsOf(input),
        ...(inputResponses === undefined ? {} : { inputResponses }),
        ...(requestState === undefined ? {} : { requestState }),
        ...(timeout === undefined ? {} : { timeout }),
      })
      .pipe(Effect.map(completedOutputOf));

  const execute = (input: McpToolInvocation) =>
    invoke(input).pipe(
      Effect.map((output): McpToolOutput => output),
      Effect.catchTags({
        McpUnauthorizedError: ({ reason }) =>
          Effect.succeed<McpToolOutput>({ status: "connection-required", connectorId, reason }),
        McpInsufficientScopeError: ({ requiredScope }) =>
          Effect.succeed<McpToolOutput>({ status: "scope-required", connectorId, requiredScope }),
        McpInputRequiredError: ({ requests, requestState }) =>
          Effect.succeed<McpToolOutput>({
            status: "input-required",
            connectorId,
            requests,
            requestState,
          }),
        McpToolNotFoundError: () => failedOutput(connectorId, "tool-not-found"),
        McpUnsupportedProtocolVersionError: () => failedOutput(connectorId, "stale"),
        McpHeaderMismatchError: () => failedOutput(connectorId, "stale"),
        McpTransportError: ({ reason }) =>
          failedOutput(
            connectorId,
            Match.value(reason).pipe(
              Match.when("Timeout", () => "timeout" as const),
              Match.when("Blocked", () => "blocked" as const),
              Match.when("TooLarge", () => "too-large" as const),
              Match.when("Protocol", () => "protocol" as const),
              Match.whenOr("Unreachable", "Unavailable", () => "unavailable" as const),
              Match.exhaustive,
            ),
          ),
        McpConnectorNotFoundError: () => failedOutput(connectorId, "unavailable"),
        McpConnectorUnavailableError: () => failedOutput(connectorId, "unavailable"),
        McpOAuthStorageError: () => failedOutput(connectorId, "unavailable"),
      }),
      Effect.withSpan("mcpClient.agentTool.execute", {
        attributes: { "mcp.connector_id": connectorId, "mcp.tool": policy.tool.name },
      }),
    );

  return {
    key: mcpToolKey({ connectorSlug: connector.slug, toolName: policy.tool.name }),
    connectorId,
    connectorName: connector.name,
    toolName: policy.tool.name,
    annotations: {
      readOnly: policy.readOnly,
      destructive: policy.destructive,
      idempotent: policy.idempotent,
      openWorld: policy.openWorld,
    },
    approval: Option.liftPredicate(
      approvalSummaryOf({ connector, policy }),
      () => policy.requiresApproval,
    ),
    invoke,
    call: execute,
    tool: tool({
      description: untrustedContent({
        source: connector.name,
        text: policy.tool.description ?? policy.tool.title ?? policy.tool.name,
      }),
      inputSchema: jsonSchema<Record<string, unknown>>(
        modelInputSchema(policy.tool.inputSchema) as JSONSchema7,
      ),
      execute: (input, { abortSignal }) => run(execute({ arguments: input }), abortSignal),
      toModelOutput: ({ output }) => modelOutputOf(output, connector.name),
    }),
  };
};

export const makeMcpAgentTools = Effect.fn("mcpClient.makeAgentTools")(function* ({
  session,
  memberId,
  connectors,
}: MakeMcpAgentToolsOptions) {
  const runtime = yield* Effect.runtime<never>();

  const run = <A>(effect: Effect.Effect<A>, signal: AbortSignal | undefined) =>
    Runtime.runPromise(runtime, effect, { signal });

  return pipe(
    connectors,
    Array.flatMap((connector) =>
      Array.map(usableToolPolicies(connector), (policy) =>
        makeAgentTool({ session, memberId, connector, policy, run }),
      ),
    ),
    Array.dedupeWith((left, right) => left.key === right.key),
  );
});

export type McpAgentTool = Effect.Effect.Success<ReturnType<typeof makeMcpAgentTools>>[number];
