import type { Tool } from "@effect/ai";
import type { ToolCallCaptureData } from "@posthog/mcp";
import type { McpAnalytics } from "#mcp/services/analytics";
import {
  AgentConversationContext,
  type AgentConversationContextValue,
} from "@reintersect/background-jobs/ai/tools";
import { CurrentUser } from "@reintersect/effect/services";
import { Clock, type Context, Effect, Option } from "effect";
import { captureToolDefect } from "#mcp/utils/sentrySpan";
import { toolCallOutcome } from "#mcp/utils/toolCallOutcome";

export interface WithExecuteToolCallOptions<C extends Context.Context<any>> {
  currentUser: CurrentUser["Type"];
  conversationContext: AgentConversationContextValue;
  context: C;
  posthog: McpAnalytics;
  startedAt: number;
  capture: Partial<ToolCallCaptureData> & { toolName: string };
}

export const withExecuteToolCall =
  <C extends Context.Context<any>, T extends Tool.Any>({
    currentUser,
    conversationContext,
    context,
    posthog,
    startedAt,
    capture,
  }: WithExecuteToolCallOptions<C>) =>
  <A extends Tool.HandlerResult<T>, E extends Tool.Failure<T>, R>(e: Effect.Effect<A, E, R>) =>
    e.pipe(
      Effect.provideService(CurrentUser, currentUser),
      Effect.provideService(AgentConversationContext, conversationContext),
      Effect.provide(context),
      Effect.exit,
      Effect.andThen((exit) =>
        Effect.gen(function* () {
          const outcome = toolCallOutcome(exit);
          const finishedAt = yield* Clock.currentTimeMillis;

          yield* posthog.captureToolCall({
            ...capture,
            durationMs: finishedAt - startedAt,
            ...outcome.capture,
          });

          if (Option.isSome(outcome.defect)) {
            yield* captureToolDefect(capture.toolName, outcome.defect.value);
          }

          return outcome.result;
        }),
      ),
    );
