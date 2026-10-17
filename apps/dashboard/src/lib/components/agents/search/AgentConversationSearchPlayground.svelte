<script lang="ts">
  import type { Snippet } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import {
    STORY_COMPLETE,
    STORY_ERRORED,
    STORY_UNKNOWN,
    STORY_ZERO_SESSION,
  } from "$lib/components/zero/storyZero";
  import { turnStateFixture } from "$lib/story/turnStateFixtures";

  interface StoryConversation {
    readonly id: string;
    readonly title: string;
  }

  type StoryState = "loading" | "error" | "complete";

  interface Props {
    children: Snippet;
    conversations?: ReadonlyArray<StoryConversation>;
    state?: StoryState;
  }

  const { children, conversations = [], state = "complete" }: Props = $props();

  const LAST_MESSAGE_AT = Date.parse("2026-09-18T09:00:00.000Z");

  const rows = $derived(
    conversations.map(({ id, title }) => ({
      id,
      title,
      conversationType: "reintersect",
      modelId: "claude-sonnet-4-5",
      memberId: STORY_ZERO_SESSION.memberId,
      organizationId: STORY_ZERO_SESSION.orgId,
      lastMessageAt: LAST_MESSAGE_AT,
      createdAt: LAST_MESSAGE_AT,
      updatedAt: LAST_MESSAGE_AT,
      ...turnStateFixture({ id, messageCount: 4, eventCount: 4, updatedAt: LAST_MESSAGE_AT }),
      hasMultipleParticipants: false,
      lastRespondedAt: null,
      lastRespondedById: null,
      archivedAt: null,
      summaries: [],
      member: { id: STORY_ZERO_SESSION.memberId, user: { firstName: "Ada", lastName: "Lovelace" } },
      sharedWithMembers: [],
      sharedWithCircles: [],
      readStates: undefined,
      mutes: undefined,
      toolApprovals: [],
    })),
  );
  const details = $derived.by(() => {
    if (state === "loading") return STORY_UNKNOWN;
    if (state === "error") return STORY_ERRORED;
    return STORY_COMPLETE;
  });

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, {
    memberId: STORY_ZERO_SESSION.memberId,
    orgId: STORY_ZERO_SESSION.orgId,
    userId: STORY_ZERO_SESSION.userId,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setStoryZero(
    () => ({ current: rows, details }),
    async () => undefined,
  );
</script>

<QueryClientProvider client={new QueryClient()}>
  <Tooltip.Provider> {@render children()} </Tooltip.Provider>
</QueryClientProvider>
