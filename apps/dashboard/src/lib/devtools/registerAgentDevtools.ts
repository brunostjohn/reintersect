import { agentDevtoolsSeam, DevToolsChatTransport } from "$lib/components/agents/devtools";
import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";

export const registerAgentDevtools = () => {
  agentDevtoolsSeam.store = agentChatDevTools;
  agentDevtoolsSeam.wrapTransport = (transport) => new DevToolsChatTransport(transport);
};
