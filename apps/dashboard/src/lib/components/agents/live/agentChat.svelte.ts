import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatInit } from "ai";
import type { LiveSink } from "./types";
import { AbstractChat } from "ai";
import { LiveChatState } from "./liveChatState.svelte";

interface AgentChatInit extends ChatInit<AgentUIMessage> {
  sink: LiveSink;
}

export class AgentChat extends AbstractChat<AgentUIMessage> {
  constructor({ messages = [], sink, ...init }: AgentChatInit) {
    super({ ...init, state: new LiveChatState({ messages, sink }) });
  }
}
