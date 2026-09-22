import { getContext, setContext } from "svelte";

const PREVIEW_CONTEXT_KEY = Symbol("agent-mdx-preview-conversation");

export type PreviewConversationLookup = () => string | undefined;

export const setPreviewConversationContext = (conversationId: PreviewConversationLookup) =>
  setContext(PREVIEW_CONTEXT_KEY, conversationId);

export const getPreviewConversationContext = () =>
  getContext<PreviewConversationLookup | undefined>(PREVIEW_CONTEXT_KEY);
