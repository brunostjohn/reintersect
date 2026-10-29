<script lang="ts">
  import type { StoryPageRow } from "@reintersect/zero";
  import type { StoryRows } from "$lib/components/ui/settings/parts/publicLinks/publicLinksStoryZero";
  import type { StoryMergeTarget } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { Array } from "effect";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { storiesStoryViews } from "$lib/components/stories/storiesStoryZero";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import StoryMergeDialog from "./StoryMergeDialog.svelte";

  interface Props {
    rows: StoryRows<StoryPageRow>;
    storyId: string;
    title: string;
    narrower?: ReadonlyArray<string>;
    pending?: boolean;
  }

  const { rows, storyId, title, narrower = [], pending = false }: Props = $props();

  let open = $state(true);
  let refused = $state.raw<ReadonlyArray<string>>([]);

  const merge = ({ id }: StoryMergeTarget) => {
    if (Array.contains(narrower, id)) refused = [...refused, id];
    else open = false;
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
  setStoryZero(storiesStoryViews({ rows: untrack(() => rows) }));
</script>

<Tooltip.Provider delayDuration={700}>
  <main class="flex h-dvh items-start justify-center bg-background p-8 text-foreground">
    <button
      type="button"
      class="rounded-md border border-border/70 px-3 py-1.5 text-[13px] text-foreground/80 hover:bg-muted/60"
      onclick={() => (open = true)}
    >
      {m.stories_page_merge_into()}
    </button>
    <StoryMergeDialog bind:open {storyId} {title} {refused} {pending} onmerge={merge} />
  </main>
</Tooltip.Provider>
<Toaster />
