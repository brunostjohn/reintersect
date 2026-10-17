<script lang="ts">
  import type { AppConversation, AppStream } from "./types";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { appActivityAt } from "@reintersect/zero/helpers";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { COMPLETE, ERRORED, UNKNOWN } from "$lib/components/agents/storyZero";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import AppStreamsView from "./AppStreamsView.svelte";
  import { STORY_JOINED_AT, setAppStreamsStoryZero } from "./appStreamsStoryFixtures";

  type StoryStreamsState = "loading" | "error" | ReadonlyArray<AppStream>;

  interface Props {
    streams: StoryStreamsState;
    conversations?: ReadonlyArray<AppConversation>;
    role?: "member" | "admin";
    circleLoading?: boolean;
  }

  const { streams, conversations = [], role = "member", circleLoading = false }: Props = $props();

  const unseenFor = (args: unknown) => {
    const { appStreamId, after } = args as { appStreamId?: string; after: number };

    return conversations.filter(
      (row) => row.appStreamId === appStreamId && (appActivityAt(row) ?? 0) > after,
    );
  };

  const queryClient = new QueryClient();

  setIsPhoneContext();
  const appShell = setAppShellContext();
  const circle = { id: "team-story", slug: "product", name: "Product", emoji: "🧭" };
  const meMember = { id: "team-member-story", teamId: "team-story", createdAt: STORY_JOINED_AT };

  const streamsView = (state: StoryStreamsState) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return { current: state, details: COMPLETE };
  };

  setAppStreamsStoryZero((queryName, args) => {
    if (queryName === "circles.myCircles")
      return { current: [{ team: circle }], details: COMPLETE };
    if (queryName === "circles.thisCircle")
      return circleLoading
        ? { current: undefined, details: UNKNOWN }
        : { current: circle, details: COMPLETE };
    if (queryName === "circles.meMember")
      return { current: { ...meMember, role }, details: COMPLETE };
    if (queryName === "appStreams.forCircle") return streamsView(streams);
    if (queryName === "appStreams.unseenConversations")
      return { current: unseenFor(args), details: COMPLETE };
    if (queryName === "appStreams.conversations")
      return { current: conversations, details: COMPLETE };

    return { current: undefined, details: UNKNOWN };
  });
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider>
    <main
      bind:this={appShell.mainContent}
      class="h-screen overflow-y-auto bg-background text-foreground"
    >
      <div class="mx-auto w-full max-w-[704px] px-4 py-6">
        <AppStreamsView teamSlug="product" />
      </div>
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
