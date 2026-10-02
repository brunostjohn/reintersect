import type { AgentErrorData, AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ModelProvider } from "@reintersect/database";
import type { ChatTransport } from "ai";
import type { AgentChat } from "$lib/components/agents/live";
import type { TurnPhase } from "$lib/components/agents/model";

export type ForcedProviderGate = "none" | "stale" | "unblock";

export interface ForcedModel {
  modelId: string;
  vendor: ModelProvider;
}

export interface AgentChatDevToolsHandle {
  chat: AgentChat;
  readonly liveVersion: number;
  readonly liveTailRows: number;
  readonly conversationId: string | undefined;
  readonly ongoingStreamId: string | null;
  readonly turnPhase: TurnPhase;
  readonly reconnectAttempts: number;
  readonly hasExhaustedReconnects: boolean;
  readonly isStopping: boolean;
}

interface AgentChatDevToolsStore {
  readonly forcedProviderGate: ForcedProviderGate | null;
  readonly forcedModel: ForcedModel | null;
  readonly simulatedError: AgentErrorData | null;
  readonly forceExhaustedReconnects: boolean;
  register(handle: AgentChatDevToolsHandle): void;
  unregister(handle: AgentChatDevToolsHandle): void;
}

type WrapChatTransport = (
  transport: ChatTransport<AgentUIMessage>,
) => ChatTransport<AgentUIMessage>;

class AgentDevtoolsSeam {
  store = $state.raw<AgentChatDevToolsStore | null>(null);
  wrapTransport: WrapChatTransport | null = null;
}

export const agentDevtoolsSeam = new AgentDevtoolsSeam();

export class AgentDevtoolsSeamTransport implements ChatTransport<AgentUIMessage> {
  readonly #inner: ChatTransport<AgentUIMessage>;

  constructor(inner: ChatTransport<AgentUIMessage>) {
    this.#inner = inner;
  }

  #target() {
    const { wrapTransport } = agentDevtoolsSeam;

    return wrapTransport === null ? this.#inner : wrapTransport(this.#inner);
  }

  sendMessages(options: Parameters<ChatTransport<AgentUIMessage>["sendMessages"]>[0]) {
    return this.#target().sendMessages(options);
  }

  reconnectToStream(options: Parameters<ChatTransport<AgentUIMessage>["reconnectToStream"]>[0]) {
    return this.#target().reconnectToStream(options);
  }
}
