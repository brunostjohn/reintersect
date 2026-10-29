<script module lang="ts">
  const EMPTY_LINE = { kind: "instruction", text: "" } as const;
</script>

<script lang="ts">
  import type { StoryGuidanceDraft, StoryGuidanceNewLine } from "./types";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import StoryGuidanceComposer from "./StoryGuidanceComposer.svelte";

  interface Props {
    limit: number;
    open: boolean;
    draft: StoryGuidanceDraft | null;
    agent: string;
    onopen: () => void;
    oncancel: () => void;
    onadd: (line: StoryGuidanceNewLine) => void;
  }

  const { limit, open, draft, agent, onopen, oncancel, onadd }: Props = $props();
</script>

{#if open}
  {#key draft}
    <StoryGuidanceComposer
      initial={draft ?? EMPTY_LINE}
      {limit}
      refused={draft?.refused ?? false}
      {agent}
      {onadd}
      {oncancel}
    />
  {/key}
{:else if limit === 0}
  <p
    class="m-0 py-1 text-pretty text-[13px] leading-5 text-muted-foreground"
    data-story-guidance-full=""
  >
    {m.stories_page_guidance_full()}
  </p>
{:else}
  <button
    type="button"
    class="-ms-1.5 inline-flex h-7 w-fit items-center gap-1.5 rounded-md px-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={onopen}
    data-story-guidance-add=""
  >
    <Plus class="size-3.5" aria-hidden="true" />
    {m.stories_page_guidance_add()}
  </button>
{/if}
