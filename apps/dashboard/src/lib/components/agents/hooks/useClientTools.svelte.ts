import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { TranscriptSummary } from "@reintersect/database/agentTranscript";
import type { AgentChat, LiveItem, LiveSegmentRow } from "$lib/components/agents/live";
import type { ConversationTurns } from "$lib/components/agents/turns";
import {
  type ClientToolName,
  type ClientTools,
  clientTools,
} from "@reintersect/background-jobs/ai/clientTools";
import { Array, Option, pipe } from "effect";

const TOOL_PREFIX = "tool-";

interface UseClientToolsInputs {
  chat: AgentChat;
  turns: ConversationTurns;
  isGenerating: boolean;
}

type AgentUIMessagePart = AgentUIMessage["parts"][number];

export type PendingClientToolPart = Extract<
  AgentUIMessagePart,
  { type: `tool-${ClientToolName}`; state: "input-available" }
>;

export type PendingClientTool = {
  [K in ClientToolName]: {
    toolName: K;
    toolCallId: string;
    messageId: string;
    input: ClientTools[K]["input"];
    submit: (output: ClientTools[K]["output"]) => Promise<void>;
    skip: (output: ClientTools[K]["output"]) => Promise<void>;
  };
}[ClientToolName];

interface PendingToolCall {
  messageId: string;
  part: PendingClientToolPart;
}

interface LivePendingOptions {
  summary: TranscriptSummary | undefined;
  tailRows: readonly LiveSegmentRow[];
  liveItems: (chainAnchor: number) => readonly LiveItem[];
}

export const isPendingClientToolPart = (part: AgentUIMessagePart): part is PendingClientToolPart =>
  part.type.startsWith(TOOL_PREFIX) &&
  part.type.slice(TOOL_PREFIX.length) in clientTools &&
  "state" in part &&
  part.state === "input-available";

const persistedPendingPart = (summary: TranscriptSummary | undefined) =>
  pipe(
    Array.head(summary?.pendingClientTools ?? []),
    Option.map(
      ({ type, toolCallId, input }) =>
        ({ type, toolCallId, state: "input-available", input }) as PendingClientToolPart,
    ),
  );

const openChainAnchors = (summary: TranscriptSummary | undefined) => {
  const segment = summary?.lastSegment;

  return segment?.kind === "chain" ? [segment.anchor] : [];
};

const livePendingPart = ({ summary, tailRows, liveItems }: LivePendingOptions) =>
  pipe(
    tailRows,
    Array.filterMap(({ assistantSegment }) =>
      assistantSegment.kind === "chain" ? Option.some(assistantSegment.anchor) : Option.none(),
    ),
    Array.prependAll(openChainAnchors(summary)),
    Array.flatMap(liveItems),
    Array.map(({ part }) => part),
    Array.findFirst(isPendingClientToolPart),
  );

const chatHoldsToolCall = (chat: AgentChat, toolCallId: string) =>
  chat.messages.some((message) =>
    message.parts.some((part) => "toolCallId" in part && part.toolCallId === toolCallId),
  );

export class ClientToolsState {
  readonly #inputs: () => UseClientToolsInputs;

  #dismissedToolCallId = $state<string | null>(null);

  readonly #pendingCall = $derived.by((): PendingToolCall | undefined => {
    const { isGenerating, turns } = this.#inputs();

    if (isGenerating || !turns.isAwaitingUser) return undefined;

    const messageId = turns.lastAssistantMessageId;

    if (messageId === undefined) return undefined;

    const view = turns.view(messageId);
    const part = Option.orElse(persistedPendingPart(view.summary), () =>
      livePendingPart({
        summary: view.summary,
        tailRows: turns.tailRows,
        liveItems: (anchor) => view.liveItems(anchor),
      }),
    );

    return Option.match(part, {
      onNone: () => undefined,
      onSome: (pending) => ({ messageId, part: pending }),
    });
  });

  constructor(inputs: () => UseClientToolsInputs) {
    this.#inputs = inputs;
  }

  get pending(): PendingClientTool | undefined {
    const call = this.#pendingCall;

    if (call === undefined) return undefined;

    const { messageId, part } = call;
    const { chat } = this.#inputs();
    const toolName = part.type.slice(TOOL_PREFIX.length) as ClientToolName;

    const recordOutput = async (output: ClientTools[ClientToolName]["output"]) => {
      if (!chatHoldsToolCall(chat, part.toolCallId)) {
        chat.messages = [
          ...chat.messages.filter(({ id }) => id !== messageId),
          {
            id: messageId,
            role: "assistant",
            parts: [$state.snapshot(part) as AgentUIMessagePart],
          },
        ];
      }

      await chat.addToolOutput({
        tool: toolName,
        toolCallId: part.toolCallId,
        output,
      } as Parameters<AgentChat["addToolOutput"]>[0]);
    };

    return {
      toolName,
      toolCallId: part.toolCallId,
      messageId,
      input: part.input,
      submit: async (output: ClientTools[ClientToolName]["output"]) => {
        await recordOutput(output);
        await chat.sendMessage(undefined, {
          body: {
            clientToolResult: { messageId, toolCallId: part.toolCallId, toolName, output },
          },
        });
      },
      skip: recordOutput,
    } as PendingClientTool;
  }

  get promptBlocked() {
    const call = this.#pendingCall;

    return call !== undefined && call.part.toolCallId !== this.#dismissedToolCallId;
  }

  get promptBlockedBy(): ClientToolName | undefined {
    return this.promptBlocked ? this.pending?.toolName : undefined;
  }

  dismiss() {
    this.#dismissedToolCallId = this.#pendingCall?.part.toolCallId ?? null;
  }
}

export const useClientTools = (inputs: () => UseClientToolsInputs) => new ClientToolsState(inputs);
