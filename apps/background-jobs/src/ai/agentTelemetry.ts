import type { ModelProvider } from "@reintersect/database";
import type { AgentConversationPurpose, ReasoningEffort } from "@reintersect/effect/schema";
import type {
  AiEventProperties,
  AiModelParameters,
  AiPromptRef,
  AiTraceInit,
} from "@reintersect/effect/services";
import type { Telemetry } from "ai";
import type { ClientToolResult } from "#ai/clientTools/index";
import type { AgentUIMessage } from "#exports/ai/index";
import { DevToolsTelemetry } from "@ai-sdk/devtools";
import { makePostHogTelemetry } from "@reintersect/effect/ai";
import { isConnectorToolName } from "@reintersect/effect/schema";
import { Effect, Option, pipe } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { getUserContent } from "#exports/ai/index";
import { IS_LOCAL_DEVELOPMENT } from "#instrumentEnvironment";

const AGENT_FEATURE = "agent";

export interface AgentTelemetryOptions {
  readonly modelProvider: ModelProvider;
  readonly prompt: AiPromptRef;
  readonly spanName: string;
  readonly properties?: AiEventProperties | undefined;
  readonly modelParameters?: AiModelParameters | undefined;
}

export const agentTelemetryIntegrations = Effect.fn("ai.agentTelemetryIntegrations")(function* (
  options: AgentTelemetryOptions,
) {
  const posthog = yield* makePostHogTelemetry({
    ...options,
    isConnectorTool: isConnectorToolName,
    properties: { feature: AGENT_FEATURE, ...options.properties },
  });

  const integrations: Telemetry[] = IS_LOCAL_DEVELOPMENT
    ? [DevToolsTelemetry(), posthog]
    : [posthog];

  return integrations;
});

export type AgentTurnTrigger =
  | "user"
  | "client_tool_result"
  | "queued_message"
  | "coding_continuation"
  | "agent_initiation";

export interface AgentTurnTriggerSource {
  readonly clientToolResult?: unknown;
  readonly queuedMessageId?: string | undefined;
  readonly continuationTaskIds?: ReadonlyArray<string> | undefined;
  readonly initiationId?: string | undefined;
}

export const agentTurnTrigger = ({
  clientToolResult,
  queuedMessageId,
  continuationTaskIds,
  initiationId,
}: AgentTurnTriggerSource): AgentTurnTrigger =>
  pipe(
    Option.fromNullable(initiationId),
    Option.as("agent_initiation" as const),
    Option.orElse(() =>
      Option.fromNullable(continuationTaskIds).pipe(Option.as("coding_continuation" as const)),
    ),
    Option.orElse(() =>
      Option.fromNullable(queuedMessageId).pipe(Option.as("queued_message" as const)),
    ),
    Option.orElse(() =>
      Option.fromNullable(clientToolResult).pipe(Option.as("client_tool_result" as const)),
    ),
    Option.getOrElse((): AgentTurnTrigger => "user"),
  );

export interface AgentTurnUserData {
  readonly memberId: string;
  readonly orgId: string;
  readonly userId: string;
}

export interface AgentTurnTraceOptions {
  readonly streamId: string;
  readonly chatId: string;
  readonly purpose: AgentConversationPurpose;
  readonly assistantMessageId: string | undefined;
  readonly userData: AgentTurnUserData;
  readonly modelProvider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort | undefined;
  readonly promptRef: AiPromptRef;
  readonly replaySessionId: string | undefined;
  readonly enabled: boolean;
  readonly startedAt: number | undefined;
  readonly input: unknown;
  readonly trigger: AgentTurnTrigger;
  readonly queuedMessageId?: string | undefined;
  readonly continuationTaskIds?: ReadonlyArray<string> | undefined;
  readonly initiationId?: string | undefined;
}

export const agentTurnTraceInit = (options: AgentTurnTraceOptions): AiTraceInit => ({
  name: "agent_turn",
  traceId: options.streamId,
  sessionId: options.chatId,
  distinctId: options.userData.userId,
  groups: { organization: options.userData.orgId },
  replaySessionId: options.replaySessionId,
  enabled: options.enabled,
  startedAt: options.startedAt,
  input: options.input,
  properties: {
    feature: AGENT_FEATURE,
    conversation_id: options.chatId,
    conversation_purpose: options.purpose,
    assistant_message_id: options.assistantMessageId,
    member_id: options.userData.memberId,
    workspace_id: options.userData.orgId,
    model_provider: options.modelProvider,
    model_id: options.modelId,
    reasoning_effort: options.reasoningEffort,
    prompt_name: options.promptRef.name,
    prompt_version: options.promptRef.version,
    turn_trigger: options.trigger,
    queued_message_id: options.queuedMessageId,
    continuation_task_ids: options.continuationTaskIds?.join(","),
    initiation_id: options.initiationId,
  },
});

export const agentTurnInput = (
  newUiMessage: AgentUIMessage | undefined,
  clientToolResult: ClientToolResult | undefined,
) =>
  clientToolResult === undefined
    ? {
        user_message: Option.fromNullable(newUiMessage).pipe(
          Option.flatMap((message) => Option.fromNullable(getUserContent(message))),
          Option.match({ onNone: () => "", onSome: agentDocToMarkdown }),
        ),
      }
    : { client_tool_result: { tool_name: clientToolResult.toolName } };
