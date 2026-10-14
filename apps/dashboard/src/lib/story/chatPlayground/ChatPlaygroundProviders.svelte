<script lang="ts">
  import type { Snippet } from "svelte";
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { ChatPlaygroundWorld } from "./world.svelte";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { onDestroy, setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { setStoryComposerContexts } from "$lib/components/circleChat/chat/storyComposerContexts";
  import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import { memberIdOf, PLAYGROUND_TEAM_ID, PLAYGROUND_TEAM_SLUG } from "./chatRowFixtures";

  interface Props {
    world: ChatPlaygroundWorld;
    initialFocus?: string | null;
    children: Snippet;
  }

  const { world, initialFocus = null, children }: Props = $props();

  const storyWorld = untrack(() => world);
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const authContext: AuthContext = {
    get memberId() {
      return memberIdOf(storyWorld.viewer);
    },
    get userId() {
      return `user-${storyWorld.viewer}`;
    },
    orgId: "organization-story",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };

  setContext(AUTH_CTX_KEY, authContext);
  setIsPhoneContext();
  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter());
  setStoryZero(storyWorld.viewFor, storyWorld.mutate, {
    memberId: authContext.memberId,
    userId: authContext.userId,
  });
  setIdleContext();
  setSendKeyPreferencesContext(authContext.userId);
  setStoryComposerContexts();

  const interaction = provideChatInteraction({
    teamId: () => PLAYGROUND_TEAM_ID,
    teamSlug: () => PLAYGROUND_TEAM_SLUG,
  });

  const focus = untrack(() => initialFocus);
  if (focus !== null) interaction.focus([focus], "tag");

  onDestroy(() => {
    storyWorld.destroy();
    queryClient.clear();
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>{@render children()}</Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
