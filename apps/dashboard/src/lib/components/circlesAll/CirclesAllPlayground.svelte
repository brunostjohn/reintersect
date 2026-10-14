<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { useCircleLists } from "$lib/preferences/circleLists.svelte";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { provideCircleActivityVisit } from "$lib/stores/circleActivityVisit.svelte";
  import { provideCircleFeedPageSize } from "$lib/stores/circleFeedPageSize";
  import CirclesAllView from "./CirclesAllView.svelte";
  import {
    STORY_ALL_CIRCLES,
    STORY_CROWD_CIRCLES,
    STORY_DISCOVER_CROWD,
    STORY_SESSION,
    type StoryCircle,
    storyCircleMenu,
    storyDiscoverList,
    storyMembership,
    storyMention,
    storyWaiting,
  } from "./circlesStoryFixtures";

  interface Props {
    state?: "populated" | "quiet-open" | "loading" | "error" | "empty" | "discover-error";
    admin?: boolean;
    circles?: ReadonlyArray<StoryCircle>;
    crowd?: boolean;
    discoverCrowd?: boolean;
  }

  const {
    state = "populated",
    admin = true,
    circles = STORY_ALL_CIRCLES,
    crowd = false,
    discoverCrowd = false,
  }: Props = $props();

  const appShell = setAppShellContext();

  const source = $derived.by(() => {
    if (crowd) return STORY_CROWD_CIRCLES;
    if (discoverCrowd) return STORY_DISCOVER_CROWD;

    return circles;
  });
  const memberships = $derived(source.map(storyMembership));
  const menu = $derived(storyCircleMenu({ memberships, admin }));
  const discover = $derived(storyDiscoverList(state === "empty" ? [] : source));

  const membershipsView = () => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error") return { current: undefined, details: ERRORED };
    if (state === "empty") return { current: [], details: COMPLETE };

    return { current: memberships, details: COMPLETE };
  };

  const discoverView = (view: (args: unknown) => unknown, args: unknown) => {
    if (state === "loading") return { current: undefined, details: UNKNOWN };
    if (state === "error" || state === "discover-error") {
      return { current: undefined, details: ERRORED };
    }

    return { current: view(args), details: COMPLETE };
  };

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setIsPhoneContext();
  provideCircleFeedPageSize();
  provideCircleActivityVisit();
  useCircleLists().setExpanded(
    "quiet",
    untrack(() => state === "quiet-open"),
  );
  setStoryZero((queryName, args) => {
    if (queryName === "circles.myCircles") return membershipsView();
    if (queryName === "circles.thisCircle") {
      return { current: menu.thisCircle(args), details: COMPLETE };
    }
    if (queryName === "circles.meMember") {
      return { current: menu.meMember(args), details: COMPLETE };
    }
    if (queryName === "favourites.mine") return { current: [], details: COMPLETE };
    if (queryName === "circles.waitingOnMe") {
      return {
        current: [
          storyWaiting("launch", "Pricing page sign-off"),
          storyWaiting("acme", "Contract renewal"),
        ],
        details: COMPLETE,
      };
    }
    if (queryName === "circles.myUnreadMentions") {
      return { current: [storyMention("hiring")], details: COMPLETE };
    }
    if (queryName === "circles.discoverPage") return discoverView(discover.page, args);
    if (queryName === "circles.discoverRow") return discoverView(discover.single, args);
    if (queryName === "people.myPeople") {
      return {
        current: [{ id: "member-fabia", fromChatMessages: { id: "dm-fabia" } }],
        details: COMPLETE,
      };
    }
    if (queryName === "people.meMember") {
      return {
        current: { id: STORY_SESSION.memberId, role: admin ? "owner" : "member" },
        details: COMPLETE,
      };
    }

    return { current: undefined, details: COMPLETE };
  });
</script>

<QueryClientProvider client={queryClient}>
  <main
    bind:this={appShell.mainContent}
    class="h-dvh overflow-y-auto overscroll-contain bg-background text-foreground"
  >
    <CirclesAllView />
  </main>
</QueryClientProvider>
