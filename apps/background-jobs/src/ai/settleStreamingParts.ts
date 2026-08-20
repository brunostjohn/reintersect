import type { AgentUIMessage } from "#exports/ai/index";
import { Array } from "effect";

type AgentUIMessagePart = AgentUIMessage["parts"][number];
type ProsePart = Extract<AgentUIMessagePart, { type: "reasoning" | "text" }>;

const isStreamingProsePart = (part: AgentUIMessagePart): part is ProsePart =>
  (part.type === "reasoning" || part.type === "text") && part.state === "streaming";

const settlePart = (part: AgentUIMessagePart): AgentUIMessagePart =>
  isStreamingProsePart(part) ? { ...part, state: "done" } : part;

export const settleStreamingParts = (message: AgentUIMessage): AgentUIMessage =>
  message.parts.some(isStreamingProsePart)
    ? { ...message, parts: Array.map(message.parts, settlePart) }
    : message;
