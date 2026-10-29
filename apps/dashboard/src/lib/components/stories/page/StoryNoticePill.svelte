<script lang="ts">
  import type { StoryCollabNotice } from "./storyScreenState";
  import { m } from "@reintersect/copy/messages";
  import { DelayedShow } from "@reintersect/zero-virtual-list";
  import { Duration } from "effect";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import { STORY_COLLAB_NOTICE_DELAY } from "./storyScreenState";

  interface Props {
    notice: Exclude<StoryCollabNotice, "none">;
    onretry: () => void;
  }

  const { notice, onretry }: Props = $props();

  const noticeFade = $derived({ duration: prefersReducedMotion.current ? 0 : 150 });
</script>

{#snippet pill()}
  <p
    class="m-0 flex h-8 items-center gap-2 rounded-full border border-border/70 bg-background/95 px-3 text-[13px] text-muted-foreground shadow-sm"
    role="status"
    transition:fade={noticeFade}
    data-story-collab-notice={notice}
  >
    {#if notice === "outdated"}
      {m.stories_page_collab_outdated()}
    {:else if notice === "offline"}
      {m.stories_page_collab_offline()}
      <button
        type="button"
        class="-me-1.5 rounded-full px-2 font-medium text-foreground/80 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={onretry}
      >
        {m.common_actions_try_again()}
      </button>
    {:else}
      {m.stories_page_collab_trying()}
    {/if}
  </p>
{/snippet}

{#if notice === "trying"}
  <DelayedShow delayMs={Duration.toMillis(STORY_COLLAB_NOTICE_DELAY)}>
    {@render pill()}
  </DelayedShow>
{:else}
  {@render pill()}
{/if}
