<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StoryPeopleState } from "$lib/components/peopleAll/peopleStoryFixtures";
  import { Sidebar } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { STORY_SESSION, storyPeopleView } from "$lib/components/peopleAll/peopleStoryFixtures";
  import ActivityViewport from "$lib/components/ui/sidebar/ActivityViewport.svelte";
  import { useSidebarSections } from "$lib/preferences";
  import { setPresenceContext } from "$lib/presence";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import People from "./People.svelte";

  interface Props {
    state?: StoryPeopleState;
    admin?: boolean;
    theme?: StoryTheme;
  }

  const { state = "populated", admin = true, theme }: Props = $props();

  const ONLINE = new Set(["member-fabia", "member-ada", "member-kai"]);

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setIdleContext();
  setPresenceContext({ isOnline: (memberId) => ONLINE.has(memberId) });
  useSidebarSections().bindUser(STORY_SESSION.userId);
  setStoryZero(untrack(() => storyPeopleView({ state, admin })));
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme} width="narrow">
    <div class="w-72 bg-background p-2 text-foreground max-md:w-full">
      <Sidebar.Provider class="min-h-0 max-h-[40rem] flex-col">
        <ActivityViewport>
          <People />
        </ActivityViewport>
      </Sidebar.Provider>
    </div>
  </PrimitiveStoryFrame>
</QueryClientProvider>
