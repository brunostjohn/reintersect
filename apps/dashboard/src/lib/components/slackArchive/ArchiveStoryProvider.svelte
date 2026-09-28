<script lang="ts">
  import type { Snippet } from "svelte";
  import { setCustomEmojiAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji";
  import { provideArchiveExpansion } from "./archiveExpansion.svelte";
  import { STORY_FEED, STORY_REPLIES } from "./archiveStoryFixtures";

  type StoryListState = "loading" | "error" | "empty" | "populated";

  interface Props {
    children: Snippet;
    feed?: StoryListState;
    thread?: StoryListState;
    expandedIds?: ReadonlyArray<string>;
    jumpTarget?: "found" | "none";
  }

  const {
    children,
    feed = "populated",
    thread = "populated",
    expandedIds = [],
    jumpTarget = "found",
  }: Props = $props();

  setContext(AUTH_CTX_KEY, {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });

  setIsPhoneContext();
  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter());

  const queryClient = new QueryClient();

  const expansion = provideArchiveExpansion();

  for (const id of untrack(() => expandedIds)) expansion.toggle(id);

  const listView = (state: StoryListState, rows: ReadonlyArray<unknown>) => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };
    if (state === "empty") return { current: [], details: COMPLETE };

    return { current: rows, details: COMPLETE };
  };

  setStoryZero((queryName) => {
    if (queryName === "slackArchive.thread") return listView(thread, STORY_REPLIES);
    if (queryName === "slackArchive.feed") return listView(feed, STORY_FEED);
    if (queryName === "slackArchive.firstAtOrAfter") {
      return { current: jumpTarget === "found" ? STORY_FEED[0] : undefined, details: COMPLETE };
    }
    if (queryName === "slackArchive.messageById")
      return { current: STORY_FEED[0], details: COMPLETE };

    return { current: undefined, details: COMPLETE };
  });
</script>

<QueryClientProvider client={queryClient}>
  <div class="bg-background text-foreground">
    {@render children()}
  </div>
</QueryClientProvider>
