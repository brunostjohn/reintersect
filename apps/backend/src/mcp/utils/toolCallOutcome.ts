import type { CallToolResult } from "@effect/ai/McpSchema";
import type { ToolCallCaptureData } from "@posthog/mcp";
import { Cause, Exit, Option } from "effect";
import { DEFECT_MESSAGE } from "#mcp/utils/constants";
import { errorResult, successResult } from "#mcp/utils/toolResult";

interface HandlerOutcome {
  readonly isFailure: boolean;
  readonly encodedResult: unknown;
}

export interface ToolCallOutcome {
  readonly capture: Partial<ToolCallCaptureData>;
  readonly result: CallToolResult;
  readonly defect: Option.Option<unknown>;
}

export const toolCallOutcome = (exit: Exit.Exit<HandlerOutcome, unknown>): ToolCallOutcome => {
  if (Exit.isSuccess(exit)) {
    const { isFailure, encodedResult } = exit.value;

    if (isFailure) {
      return {
        capture: { isError: true, error: encodedResult },
        result: errorResult(encodedResult),
        defect: Option.none(),
      };
    }

    return {
      capture: { isError: false, response: encodedResult },
      result: successResult(encodedResult),
      defect: Option.none(),
    };
  }

  const failure = Cause.failureOption(exit.cause);

  if (Option.isSome(failure)) {
    return {
      capture: { isError: true, error: failure.value },
      result: errorResult(failure.value),
      defect: Option.none(),
    };
  }

  const defect = Cause.squash(exit.cause);

  return {
    capture: { isError: true, errorType: "defect", error: defect },
    result: errorResult({ message: DEFECT_MESSAGE }),
    defect: Option.some(defect),
  };
};
