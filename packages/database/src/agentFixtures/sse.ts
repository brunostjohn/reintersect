import type { UIMessageChunk } from "ai";
import type { AgentScriptChat } from "./scripts";
import type { AgentScriptMessage } from "./scriptTypes";

export const rewriteStartChunk = (chunk: UIMessageChunk, assistantMessageId: string | undefined) =>
  assistantMessageId !== undefined && chunk.type === "start"
    ? { ...chunk, messageId: assistantMessageId }
    : chunk;

interface DrainScriptOptions {
  transcript?: AgentScriptMessage[];
  assistantMessageId?: string;
  chatId?: string;
  fallback?: string;
}

export const drainScriptChunks = async (
  script: AgentScriptChat,
  { transcript, assistantMessageId, chatId, fallback }: DrainScriptOptions = {},
) => {
  const transport = script.transport({ delayMs: undefined, fallback });
  const stream = await transport.sendMessages({
    trigger: "submit-message",
    chatId: chatId ?? "scriptchat",
    messageId: undefined,
    messages: transcript ?? script.get(1),
    abortSignal: undefined,
  });

  const chunks: UIMessageChunk[] = [];
  const reader = stream.getReader();

  while (true) {
    const { done, value } = await reader.read();

    if (done) return chunks;

    chunks.push(rewriteStartChunk(value, assistantMessageId));
  }
};

export const chunksToSSEBody = (chunks: readonly UIMessageChunk[]) =>
  chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("");

export const scriptTranscriptForTurn = (script: AgentScriptChat, turn: number) => {
  const scripted = script.get();

  return scripted.slice(0, Math.min(turn * 2 + 1, scripted.length));
};

export const scriptToSSEBody = async (script: AgentScriptChat, options: DrainScriptOptions = {}) =>
  chunksToSSEBody(await drainScriptChunks(script, options));
