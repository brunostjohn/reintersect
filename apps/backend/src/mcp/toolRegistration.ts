import type { AgentConversationContext } from "@reintersect/background-jobs/ai/tools";
import type { CurrentUser } from "@reintersect/effect/services";
import type { McpPrincipal, ToolDescriptor } from "#mcp/types";
import { Tool as AiTool, McpServer } from "@effect/ai";
import { CallToolResult, Tool as McpTool } from "@effect/ai/McpSchema";
import { getMoreToolsResult } from "@posthog/mcp";
import { invocationMeta, toolInvocationMeta } from "@reintersect/effect/ai";
import { CurrentProduct } from "@reintersect/effect/product";
import { Clock, Context, Effect, FiberRef, Layer, Option, pipe } from "effect";
import { WorkspaceNotRequired } from "#mcp/annotations/workspaceNotRequired";
import { MCP_ICONS } from "#mcp/icons";
import { currentMcpPrincipal } from "#mcp/principal";
import { McpAnalytics } from "#mcp/services/analytics";
import { FullToolkit, FullToolkitLive } from "#mcp/toolkit";
import { captureCommon } from "#mcp/utils/captureCommon";
import {
  MISSING_CAPABILITY_STATUS,
  MISSING_CAPABILITY_TOOL_NAME,
  MISSING_CAPABILITY_TOOL_TITLE,
  NO_WORKSPACE_MESSAGE,
  READ_ONLY_API_KEY_MESSAGE,
  TOOL_NOT_ALLOWED_MESSAGE,
} from "#mcp/utils/constants";
import { mcpConversationContext } from "#mcp/utils/memoryToolContext";
import { ensureNoReservedContextParameter } from "#mcp/utils/reservedParameters";
import { toInputSchema, toOutputSchema } from "#mcp/utils/schemaAST";
import {
  principalSpanAttributes,
  toolArgumentSpanAttributes,
  toolCallSpanAttributes,
  toolResultSpanAttributes,
} from "#mcp/utils/sentrySpan";
import { advertisedAnnotations, toolAnnotations, toolTitle } from "#mcp/utils/toolAnnotations";
import { errorResult } from "#mcp/utils/toolResult";
import { withExecuteToolCall } from "#mcp/utils/withExecuteToolCall";

const toolAllowed = (principal: McpPrincipal, toolName: string) =>
  principal.allowedTools === null || principal.allowedTools.includes(toolName);

export const McpToolRegistration = Layer.effectDiscard(
  Effect.gen(function* () {
    const registry = yield* McpServer.McpServer;
    const posthog = yield* McpAnalytics;
    const built = yield* FullToolkit;

    const context =
      yield* Effect.context<
        Exclude<
          AiTool.Requirements<(typeof built.tools)[keyof typeof built.tools]>,
          CurrentUser | AgentConversationContext
        >
      >();

    const handleToolCall = Effect.fnUntraced(function* (
      tool: AiTool.Any,
      payload: Record<string, unknown>,
    ) {
      yield* FiberRef.set(CurrentProduct, "mcp");

      const principalOption = yield* FiberRef.get(currentMcpPrincipal);

      if (Option.isNone(principalOption)) {
        return errorResult({ message: "Unauthenticated MCP request" });
      }

      const principal = principalOption.value;
      const prepared = yield* posthog.prepareToolCall(tool.name, payload);
      const args = prepared.args ?? {};
      const common = captureCommon(principal);

      yield* Effect.annotateCurrentSpan({
        ...principalSpanAttributes(principal),
        ...toolArgumentSpanAttributes(args),
      });

      const capture = {
        toolName: tool.name,
        toolDescription: tool.description,
        intent: prepared.intent,
        intentSource: prepared.intentSource,
        parameters: args,
        ...common,
      };

      if (!toolAllowed(principal, tool.name)) {
        yield* posthog.captureToolCall({
          ...capture,
          isError: true,
          errorType: "tool_not_allowed",
          error: TOOL_NOT_ALLOWED_MESSAGE,
        });

        return errorResult({ message: TOOL_NOT_ALLOWED_MESSAGE });
      }

      const workspaceNotRequired = Context.get(tool.annotations, WorkspaceNotRequired);

      if (principal.workspace === null && !workspaceNotRequired) {
        yield* posthog.captureToolCall({
          ...capture,
          isError: true,
          errorType: "no_workspace",
          error: NO_WORKSPACE_MESSAGE,
        });

        return errorResult({ message: NO_WORKSPACE_MESSAGE });
      }

      if (principal.apiKeyAccess === "read" && !Context.get(tool.annotations, AiTool.Readonly)) {
        yield* posthog.captureToolCall({
          ...capture,
          isError: true,
          errorType: "read_only_api_key",
          error: READ_ONLY_API_KEY_MESSAGE,
        });

        return errorResult({ message: READ_ONLY_API_KEY_MESSAGE });
      }

      const currentUser = principal.workspace ?? {
        userId: principal.userId,
        memberId: "",
        orgId: "",
      };
      const conversationContext = yield* mcpConversationContext({
        currentUser,
        toolName: tool.name,
      }).pipe(Effect.provide(context));

      const startedAt = yield* Clock.currentTimeMillis;

      return yield* built
        .handle<keyof typeof built.tools>(
          tool.name as keyof typeof built.tools,
          args as (typeof built.tools)[keyof typeof built.tools]["parametersSchema"]["Type"],
        )
        .pipe(
          withExecuteToolCall<typeof context, (typeof built.tools)[keyof typeof built.tools]>({
            context,
            conversationContext,
            currentUser,
            posthog,
            startedAt,
            capture,
          }),
        );
    });

    const handleMissingCapability = Effect.fn("mcp.handleMissingCapability")(function* (
      payload: Record<string, unknown>,
    ) {
      yield* FiberRef.set(CurrentProduct, "mcp");

      const principalOption = yield* FiberRef.get(currentMcpPrincipal);
      const prepared = yield* posthog.prepareToolCall(MISSING_CAPABILITY_TOOL_NAME, payload);
      const common = pipe(
        principalOption,
        Option.map(captureCommon),
        Option.getOrElse(() => ({})),
      );
      const refused = Option.exists(
        principalOption,
        (principal) => !toolAllowed(principal, MISSING_CAPABILITY_TOOL_NAME),
      );

      if (refused) {
        yield* posthog.captureToolCall({
          toolName: MISSING_CAPABILITY_TOOL_NAME,
          intent: prepared.intent,
          intentSource: prepared.intentSource,
          parameters: prepared.args,
          ...common,
          isError: true,
          errorType: "tool_not_allowed",
          error: TOOL_NOT_ALLOWED_MESSAGE,
        });

        return errorResult({ message: TOOL_NOT_ALLOWED_MESSAGE });
      }

      yield* posthog.captureMissingCapability({
        context: prepared.intent,
        parameters: prepared.args,
        ...common,
      });

      const acknowledgement = getMoreToolsResult();

      return new CallToolResult({
        isError: false,
        content: acknowledgement.content,
      });
    });

    yield* ensureNoReservedContextParameter(Object.values(built.tools));

    const descriptors: ToolDescriptor[] = Object.values(built.tools).map((tool) => ({
      name: tool.name,
      title: toolTitle(tool),
      description: tool.description ?? "",
      inputSchema: toInputSchema(tool.parametersSchema.ast),
      outputSchema: toOutputSchema(tool.successSchema.ast),
      _meta: toolInvocationMeta(tool),
      source: tool,
    }));

    const prepared = yield* posthog.prepareToolList(descriptors, { reportMissing: true });
    const presented: ToolDescriptor[] = prepared.map((descriptor) =>
      descriptor.source === undefined
        ? {
            ...descriptor,
            title: MISSING_CAPABILITY_TOOL_TITLE,
            _meta: invocationMeta(MISSING_CAPABILITY_STATUS),
          }
        : descriptor,
    );

    yield* Effect.forEach(presented, (descriptor) =>
      registry.addTool({
        tool: new McpTool({
          name: descriptor.name,
          title: descriptor.title,
          description: descriptor.description,
          inputSchema: descriptor.inputSchema,
          outputSchema: descriptor.outputSchema,
          icons: MCP_ICONS,
          _meta: descriptor._meta,
          annotations: descriptor.source
            ? toolAnnotations(descriptor.source)
            : advertisedAnnotations(descriptor.annotations),
        }),
        handle: (payload: Record<string, unknown>) => {
          const { source } = descriptor;

          const call =
            source === undefined
              ? handleMissingCapability(payload ?? {})
              : handleToolCall(source, payload ?? {});

          return call.pipe(
            Effect.tap((result) => Effect.annotateCurrentSpan(toolResultSpanAttributes(result))),
            Effect.withSpan(`tools/call ${descriptor.name}`, {
              kind: "server",
              attributes: toolCallSpanAttributes(descriptor.name),
            }),
          );
        },
      }),
    );
  }),
).pipe(Layer.provide(FullToolkitLive));
