import { agentDevtoolsSeam } from "$lib/components/agents/devtoolsSeam.svelte";
import { DevToolsChatTransport } from "$lib/components/agents/devtoolsTransport";
import { agentChatDevTools } from "$lib/devtools/agentChatDevTools.svelte";

export const registerAgentDevtools = () => {
  agentDevtoolsSeam.store = agentChatDevTools;
  agentDevtoolsSeam.wrapTransport = (transport) => new DevToolsChatTransport(transport);
};
