import type { ConversationCore } from "./conversationCore.svelte";
import { type AgentChatDevToolsHandle, agentDevtoolsSeam } from "$lib/components/agents/devtools";
import { dev } from "$lib/utils";

class ConversationDevtools {
  constructor(core: ConversationCore) {
    $effect(() => {
      const store = dev ? agentDevtoolsSeam.store : null;

      if (store === null) return;

      const { chat, live } = core.session;
      const handle = {
        chat,
        get liveVersion() {
          return live.version;
        },
        get liveTailRows() {
          return core.turns.tailRows.length;
        },
        get conversationId() {
          return core.conversationId;
        },
        get ongoingStreamId() {
          return core.ongoingStreamId;
        },
        get turnPhase() {
          return core.turnPhase;
        },
        get reconnectAttempts() {
          return core.reconnect.reconnectAttempts;
        },
        get hasExhaustedReconnects() {
          return core.reconnect.hasExhaustedReconnects;
        },
        get isStopping() {
          return core.generation.isStopping;
        },
      } satisfies AgentChatDevToolsHandle;

      store.register(handle);

      return () => store.unregister(handle);
    });
  }
}

export const useConversationDevtools = (core: ConversationCore) => new ConversationDevtools(core);
