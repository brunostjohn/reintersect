import { AGENT_INITIATION_SYSTEM_EVENT_KIND } from "@reintersect/database/browser";

interface InitiationCandidate {
  readonly systemEvents?: { readonly kind: string } | null;
}

export const conversationIsAgentInitiated = (conversation: InitiationCandidate) =>
  conversation.systemEvents?.kind === AGENT_INITIATION_SYSTEM_EVENT_KIND;
