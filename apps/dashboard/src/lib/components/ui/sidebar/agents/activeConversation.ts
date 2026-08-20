import { page } from "$app/state";

const AGENT_CONVERSATION_PATH = /^\/agents\/([^/]+)$/;

export const getActiveConversationId = () => {
  const shallowRouted = page.state.activeAgentConversationId;
  if (shallowRouted) return shallowRouted;

  const matched = AGENT_CONVERSATION_PATH.exec(page.url.pathname)?.[1];

  return matched === "all" ? undefined : matched;
};
