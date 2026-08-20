import type { ToolPartState } from "./types";

interface ToolInvocationOptions<Input, Output> {
  state: ToolPartState;
  toolCallId: string;
  input: Input;
  output: Output;
  errorText: string;
}

export const toolInvocation = <Input, Output>({
  state,
  toolCallId,
  input,
  output,
  errorText,
}: ToolInvocationOptions<Input, Output>) => {
  const approvalId = `${toolCallId}ap`;

  switch (state) {
    case "input-streaming":
      return { toolCallId, state, input: undefined };
    case "input-available":
      return { toolCallId, state, input };
    case "approval-requested":
      return { toolCallId, state, input, approval: { id: approvalId } };
    case "approval-responded":
      return { toolCallId, state, input, approval: { id: approvalId, approved: true } };
    case "output-available":
      return { toolCallId, state, input, output };
    case "output-error":
      return { toolCallId, state, input, errorText };
    case "output-denied":
      return {
        toolCallId,
        state,
        input,
        approval: { id: approvalId, approved: false as const, reason: "Declined by the user." },
      };
  }
};
