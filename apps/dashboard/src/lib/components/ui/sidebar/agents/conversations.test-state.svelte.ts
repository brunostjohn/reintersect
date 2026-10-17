import type { ConversationType } from "@reintersect/database/browser";
import type { ToolApprovalRowState } from "$lib/components/agents/approvals/types";

export interface ConversationFixture {
  id: string;
  title: string | null;
  toolApprovals: ReadonlyArray<ToolApprovalRowState>;
  conversationType?: ConversationType;
  memberId?: string;
  ongoingStreamId?: string | null;
  hasError?: boolean;
  lastRespondedAt?: number | null;
  lastRespondedById?: string | null;
  hasMultipleParticipants?: boolean;
  readStates?: { lastReadAt: number } | null;
  systemEvents?: { kind: string } | null;
  archivedAt?: number | null;
}

export const conversationsQuery = $state<{
  current: ConversationFixture[];
  loading: boolean;
  notFound: boolean;
  incompleteWithData: boolean;
  error: unknown;
  refetch: () => void;
}>({
  current: [],
  loading: false,
  notFound: false,
  incompleteWithData: false,
  error: undefined,
  refetch: () => {},
});

export const offListConversationQuery = $state<{
  current: ConversationFixture | undefined;
  enabledFor: string | undefined;
}>({
  current: undefined,
  enabledFor: undefined,
});

export const favouritesState = $state<{
  conversationIds: string[];
  favouritesCollapsed: boolean;
}>({
  conversationIds: [],
  favouritesCollapsed: false,
});

export const makeConversations = (count: number): ConversationFixture[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `conversation-${index}`,
    title: `Conversation ${index}`,
    memberId: "member-me",
    ongoingStreamId: null,
    toolApprovals: [],
  }));

export const resetConversationsQuery = (overrides: Partial<typeof conversationsQuery> = {}) => {
  conversationsQuery.current = overrides.current ?? [];
  conversationsQuery.loading = overrides.loading ?? false;
  conversationsQuery.notFound = overrides.notFound ?? false;
  conversationsQuery.incompleteWithData = overrides.incompleteWithData ?? false;
  conversationsQuery.error = overrides.error;
  conversationsQuery.refetch = overrides.refetch ?? (() => {});

  offListConversationQuery.current = undefined;
  offListConversationQuery.enabledFor = undefined;

  favouritesState.conversationIds = [];
  favouritesState.favouritesCollapsed = false;
};
