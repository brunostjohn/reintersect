<script module lang="ts">
  const SHARE_CLASS =
    "hidden h-7 shrink-0 items-center gap-1.5 rounded-full border border-border/70 px-2.5 text-[13px] font-medium leading-none text-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @[56rem]/story-page:inline-flex [&_svg]:size-3.5";

  const NOT_SHARED = { known: true, shareable: false };
</script>

<script lang="ts">
  import type { StoryPhase } from "@reintersect/effect/schema";
  import type { StoryPresenceEntry } from "$lib/components/stories/presence/storyPresence";
  import type { StoryHeaderShare } from "./types";
  import Share from "@lucide/svelte/icons/share";
  import { m } from "@reintersect/copy/messages";
  import { useStoryDocumentReadiness } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
  import StoryPresence from "$lib/components/stories/presence/StoryPresence.svelte";
  import StoryMenu from "./StoryMenu.svelte";
  import { StoryShareHold } from "./storyShareHold.svelte";

  interface Props {
    storyId: string;
    phase: StoryPhase;
    waitingOnMemberIds?: ReadonlyArray<string>;
    updateRequestedAt: number | null;
    presence: ReadonlyArray<StoryPresenceEntry>;
    onmerge: () => void;
    share?: StoryHeaderShare;
  }

  const {
    storyId,
    phase,
    waitingOnMemberIds = [],
    updateRequestedAt,
    presence,
    onmerge,
    share,
  }: Props = $props();

  const shareHold = new StoryShareHold({
    readiness: useStoryDocumentReadiness(),
    gate: () => share ?? NOT_SHARED,
  });

  const onshare = $derived(shareHold.visible ? share?.open : undefined);
</script>

<div class="flex items-center gap-1.5" data-story-header-actions="">
  <StoryPresence {storyId} entries={presence} />

  {#if onshare}
    <button
      type="button"
      class={SHARE_CLASS}
      aria-label={m.stories_page_share_label()}
      data-story-share=""
      onclick={() => onshare("story_header")}
    >
      <Share aria-hidden="true" />
      <span>{m.common_actions_share()}</span>
    </button>
  {/if}

  <StoryMenu {storyId} {phase} {waitingOnMemberIds} {updateRequestedAt} {onmerge} {onshare} />
</div>
