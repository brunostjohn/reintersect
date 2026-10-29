<script lang="ts">
  import type { StoryForConversationRow } from "@reintersect/zero";
  import { m } from "@reintersect/copy/messages";
  import { Popover } from "@reintersect/ui";
  import { PANE_POPOVER_CLASS } from "$lib/components/circleChat/pane/PaneStatusHistory.svelte";
  import PaneStoryMoreRow from "./PaneStoryMoreRow.svelte";

  interface Props {
    sources: ReadonlyArray<StoryForConversationRow>;
  }

  const { sources }: Props = $props();

  let open = $state(false);

  const close = () => {
    open = false;
  };
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        class="inline-flex h-7 shrink-0 items-center rounded-md px-1 tabular-nums text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted/50 data-[state=open]:text-foreground"
        aria-label={m.stories_pane_more_label({ count: sources.length })}
        data-pane-story-more=""
      >
        {m.stories_pane_more({ count: sources.length })}
      </button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content
    class={PANE_POPOVER_CLASS}
    align="start"
    sideOffset={6}
    aria-label={m.stories_pane_more_title()}
  >
    <p class="m-0 px-2 pb-1 pt-1.5 text-[11px] font-medium leading-4 text-muted-foreground">
      {m.stories_pane_more_title()}
    </p>
    <ul class="m-0 flex max-h-72 list-none flex-col overflow-y-auto p-0">
      {#each sources as source (source.id)}
        <PaneStoryMoreRow {source} onopen={close} />
      {/each}
    </ul>
  </Popover.Content>
</Popover.Root>
