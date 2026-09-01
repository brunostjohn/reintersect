import type { AiTraceOutput } from "@reintersect/effect/services";
import type { AgentErrorPart, AgentUIMessage } from "#exports/ai/index";
import { Array, Option } from "effect";
import { isAgentErrorPart } from "#exports/ai/index";

const assistantText = (message: AgentUIMessage) =>
  Array.filterMap(message.parts, (part) =>
    part.type === "text" ? Option.some(part.text) : Option.none(),
  ).join("\n\n");

const failedErrorPart = (message: AgentUIMessage) =>
  Array.findFirst(
    message.parts,
    (part): part is AgentErrorPart => isAgentErrorPart(part) && part.data.phase === "failed",
  );

export const assistantResponseSummary = (message: AgentUIMessage): AiTraceOutput => ({
  output: [{ role: "assistant", content: assistantText(message) }],
  error: Option.getOrUndefined(
    Option.map(failedErrorPart(message), ({ data }) => ({
      tag: data.kind,
      message: data.detail === undefined ? data.title : `${data.title}: ${data.detail}`,
    })),
  ),
});
