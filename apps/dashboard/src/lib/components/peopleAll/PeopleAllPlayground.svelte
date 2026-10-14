<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { StoryPeopleState } from "./peopleStoryFixtures";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { useCircleLists } from "$lib/preferences/circleLists.svelte";
  import { setPresenceContext } from "$lib/presence";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import PeopleAllView from "./PeopleAllView.svelte";
  import { STORY_SESSION, storyPeopleView } from "./peopleStoryFixtures";

  interface Props {
    state?: StoryPeopleState;
    admin?: boolean;
    quietOpen?: boolean;
    theme?: StoryTheme;
  }

  const { state = "populated", admin = true, quietOpen = false, theme }: Props = $props();

  const ONLINE = new Set(["member-fabia", "member-ada", "member-kai", "member-iris"]);

  const appShell = setAppShellContext();
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setIdleContext();
  setPresenceContext({ isOnline: (memberId) => ONLINE.has(memberId) });
  useCircleLists().setExpanded(
    "people-quiet",
    untrack(() => quietOpen),
  );
  setStoryZero(untrack(() => storyPeopleView({ state, admin })));
</script>

<QueryClientProvider client={queryClient}>
  <main bind:this={appShell.mainContent} class="h-dvh overflow-y-auto overscroll-contain">
    <PrimitiveStoryFrame {theme} width="main">
      <PeopleAllView />
    </PrimitiveStoryFrame>
  </main>
</QueryClientProvider>
