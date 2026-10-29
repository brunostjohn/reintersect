<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { PaneStoryLineReads } from "./paneStoryLineFixtures";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { StorySourceIdArgsSchema } from "@reintersect/zero/mutations";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Array, Option, Predicate, Schema } from "effect";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import PaneStoryLine from "./PaneStoryLine.svelte";
  import {
    PANE_STORY_CONVERSATION,
    PANE_STORY_POST_ID,
    paneStoryLineViews,
    paneStorySource,
  } from "./paneStoryLineFixtures";

  interface Props {
    reads: PaneStoryLineReads;
    failRemoves?: boolean;
  }

  const { reads, failRemoves = false }: Props = $props();

  let current = $state.raw<PaneStoryLineReads>(untrack(() => reads));

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  const removeSource = ({ mutatorName, args }: StoryZeroMutation) => {
    if (failRemoves) return Promise.reject(new Error("The sync connection dropped"));
    if (mutatorName !== "stories.removeSource" || Predicate.isString(current)) {
      return Promise.resolve();
    }

    const stories = current;

    current = Option.match(Schema.decodeUnknownOption(StorySourceIdArgsSchema)(args), {
      onNone: () => stories,
      onSome: ({ sourceId }) =>
        Array.filter(stories, (story, index) => paneStorySource(story, index).id !== sourceId),
    });

    return Promise.resolve();
  };

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, {
    ...STORY_ZERO_SESSION,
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
    paneStoryLineViews(() => current),
    removeSource,
  );
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={700}>
    <main class="flex h-dvh justify-center bg-background p-8 text-foreground">
      <section
        class="flex w-[24rem] max-w-full flex-col self-start border-b border-l border-border/70 pb-3 pl-4 pr-2 pt-2.5"
        data-pane-story-line-playground=""
      >
        <h2 class="m-0 text-[15px] font-semibold leading-5">
          <MachineText wrap>{PANE_STORY_CONVERSATION.title}</MachineText>
        </h2>
        <div class="mt-1.5 flex min-w-0 flex-col gap-2 pr-2">
          <MachineText wrap class="text-[13px] leading-5">
            {PANE_STORY_CONVERSATION.whereStands}
          </MachineText>
          <PaneStoryLine postId={PANE_STORY_POST_ID} />
        </div>
      </section>
    </main>
  </Tooltip.Provider>
  <Toaster />
</QueryClientProvider>
