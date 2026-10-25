import type { ConversationType } from "@reintersect/database/browser";
import type { ConversationTurnStateSource } from "@reintersect/zero/helpers";
import type { ToolApprovalRowState } from "$lib/components/agents/approvals/types";
import { turnStateFixture } from "$lib/story/turnStateFixtures";

export interface ConversationFixtureOptions {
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

export type ConversationFixture = Omit<ConversationFixtureOptions, "ongoingStreamId" | "hasError"> &
  ConversationTurnStateSource;

export const conversationFixture = ({
  ongoingStreamId = null,
  hasError = false,
  ...fixture
}: ConversationFixtureOptions): ConversationFixture => ({
  ...fixture,
  ...turnStateFixture({ id: fixture.id, ongoingStreamId, hasError }),
});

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

export const pinsState = $state<{ conversations: ConversationFixture[] }>({ conversations: [] });

export const makeConversations = (count: number): ConversationFixture[] =>
  Array.from({ length: count }, (_, index) =>
    conversationFixture({
      id: `conversation-${index}`,
      title: `Conversation ${index}`,
      memberId: "member-me",
      toolApprovals: [],
    }),
  );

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

  pinsState.conversations = [];
};

export const agentNavigation = $state<{
  pathname: string;
  activeAgentConversationId: string | undefined;
}>({ pathname: "/agents", activeAgentConversationId: undefined });
