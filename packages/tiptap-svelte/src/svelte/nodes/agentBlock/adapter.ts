import type { Component } from "svelte";
import { getContext, setContext } from "svelte";

export interface AgentBlockBodyProps {
  id: string;
  live: boolean;
}

export interface AgentBlockAdapter {
  Run: Component<AgentBlockBodyProps>;
  Decision: Component<AgentBlockBodyProps>;
  Chat: Component<AgentBlockBodyProps>;
}

const AGENT_BLOCK_ADAPTER_KEY: unique symbol = Symbol.for(
  "@reintersect/tiptap/agent-block-adapter",
);

export const setAgentBlockAdapter = (adapter: AgentBlockAdapter) =>
  setContext(AGENT_BLOCK_ADAPTER_KEY, adapter);

export const getAgentBlockAdapter = (contexts: ReadonlyMap<unknown, unknown>) =>
  contexts.get(AGENT_BLOCK_ADAPTER_KEY) as AgentBlockAdapter | undefined;

export const useOptionalAgentBlockAdapter = () =>
  getContext<AgentBlockAdapter | undefined>(AGENT_BLOCK_ADAPTER_KEY);
