import type { AIProviderCause } from "@reintersect/effect/errors";
import type {
  AgentProviderFailureCause,
  AgentTurnFailureOutcome,
  AgentTurnResult,
} from "@reintersect/effect/services";
import type { AgentStreamEnd } from "#ai/agentStream";
import type { AgentUIMessage } from "#exports/ai/index";
import { Cause, Exit, Match, Option } from "effect";
import { isAgentErrorPart } from "#exports/ai/index";

export const turnResultOf = (message: AgentUIMessage): AgentTurnResult =>
  message.parts.some((part) => isAgentErrorPart(part) && part.data.kind === "provider-declined")
    ? "declined"
    : "answered";

export interface TurnFailure {
  readonly outcome: AgentTurnFailureOutcome;
  readonly provider_cause?: AgentProviderFailureCause;
}

export interface TurnFailureOptions {
  readonly exit: Exit.Exit<unknown, unknown>;
  readonly streamEnd: Option.Option<AgentStreamEnd>;
}

const providerCauseTag = (
  providerCause: Option.Option<AIProviderCause>,
): AgentProviderFailureCause =>
  Option.match(providerCause, {
    onNone: () => "unclassified" as const,
    onSome: ({ _tag }) => _tag,
  });

export const turnFailure = ({ exit, streamEnd }: TurnFailureOptions) =>
  Exit.match(exit, {
    onFailure: (cause) =>
      Option.some<TurnFailure>({
        outcome: Cause.isInterruptedOnly(cause) ? "cancelled" : "failed",
      }),
    onSuccess: () =>
      Option.flatMap(streamEnd, (end) =>
        Match.value(end).pipe(
          Match.tag("failed", ({ providerCause }) =>
            Option.some<TurnFailure>({
              outcome: "provider_error",
              provider_cause: providerCauseTag(providerCause),
            }),
          ),
          Match.orElse(() => Option.none<TurnFailure>()),
        ),
      ),
  });
