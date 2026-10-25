<script lang="ts">
  import { Sidebar, setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import Agents from "$lib/components/ui/sidebar/agents/Agents.svelte";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { useAgentNoun, useSidebarSections } from "$lib/preferences";
  import { turnStateFixture } from "$lib/story/turnStateFixtures";

  interface Props {
    state?:
      | "loading"
      | "error"
      | "empty"
      | "fits"
      | "overflow"
      | "current6"
      | "current7"
      | "pinned";
  }

  const { state = "overflow" }: Props = $props();

  const RESPONDED_AT = new Date("2026-09-23T08:00:00.000Z").getTime();
  const SESSION = STORY_ZERO_SESSION;
  const ROW_COUNTS = {
    loading: 0,
    error: 0,
    empty: 0,
    fits: 5,
    overflow: 6,
    current6: 6,
    current7: 7,
    pinned: 9,
  } as const;
  const PINNED_IDS = { pinned: ["conversation-7", "conversation-2"] } as Partial<
    Record<NonNullable<Props["state"]>, ReadonlyArray<string>>
  >;
  const QUERY_DETAILS = {
    loading: UNKNOWN,
    error: ERRORED,
    empty: COMPLETE,
    fits: COMPLETE,
    overflow: COMPLETE,
    current6: COMPLETE,
    current7: COMPLETE,
    pinned: COMPLETE,
  } as const;
  const conversations = $derived(
    Array.from({ length: ROW_COUNTS[state] }, (_, index) => ({
      id: `conversation-${index}`,
      title: `Conversation ${index + 1}`,
      conversationType: "reintersect",
      memberId: SESSION.memberId,
      ...turnStateFixture({ id: `conversation-${index}` }),
      lastMessageAt: RESPONDED_AT,
      lastRespondedAt: RESPONDED_AT,
      lastRespondedById: SESSION.memberId,
      systemEvents: undefined,
      readStates: undefined,
      mutes: undefined,
      archivedAt: null,
      sharedWithMembers: [],
      sharedWithCircles: [],
      toolApprovals: [],
    })),
  );
  const pinnedIds = $derived(PINNED_IDS[state] ?? []);
  const queryDetails = $derived(QUERY_DETAILS[state]);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: "static", refetchOnWindowFocus: false } },
  });

  setContext(AUTH_CTX_KEY, SESSION);
  setIsPhoneContext();
  useAgentNoun().bindUser(SESSION.userId);
  useSidebarSections().bindUser(SESSION.userId);
  setStoryZero((queryName, args) => {
    if (queryName === "ai.sidebarConversations") {
      const { excludedConversationIds = [], limit } = args as {
        excludedConversationIds?: string[];
        limit?: number;
      };

      return {
        current:
          state === "loading" || state === "error"
            ? undefined
            : conversations
                .filter(({ id }) => !excludedConversationIds.includes(id))
                .slice(0, limit)
                .map((conversation) => ({
                  id: `participant-${conversation.id}`,
                  conversationId: conversation.id,
                  conversation,
                })),
        details: queryDetails,
      };
    }
    if (queryName === "ai.conversation") {
      const { id } = args as { id: string };

      return {
        current: conversations.find((conversation) => conversation.id === id),
        details: COMPLETE,
      };
    }
    if (queryName === "ai.pinnedConversations") {
      return {
        current: pinnedIds.map((conversationId, index) => ({
          id: `pin-${conversationId}`,
          conversationId,
          position: `a${index}`,
          conversation: conversations.find(({ id }) => id === conversationId),
        })),
        details: COMPLETE,
      };
    }
    if (queryName === "favourites.mine") return { current: [], details: COMPLETE };

    return { current: undefined, details: COMPLETE };
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="w-72 bg-background p-2 text-foreground">
    <Sidebar.Provider class="min-h-0 max-h-[36rem] flex-col">
      <Sidebar.Content>
        <Agents />
      </Sidebar.Content>
    </Sidebar.Provider>
  </div>
</QueryClientProvider>
