<script lang="ts">
  import type { ViewerTextReactions } from "./viewerTextReactions.svelte";
  import { m } from "@reintersect/copy/messages";
  import * as Popover from "@reintersect/ui/components/Popover";
  import { Array } from "effect";
  import ViewerReactionChip from "./ViewerReactionChip.svelte";
  import { reactionNamesSummary } from "./viewerReactions";

  interface Props {
    reactions: ViewerTextReactions;
  }

  const { reactions }: Props = $props();

  const CARD_CLASS =
    "w-max min-w-[min(15rem,calc(100vw-1rem))] max-w-[min(22rem,calc(100vw-1rem))] rounded-xl border-card-foreground/15 bg-primary-foreground p-1 text-primary shadow-lg backdrop-blur-lg backdrop-saturate-150 dark:backdrop-brightness-75";

  const rows = $derived(Array.filter(reactions.shown?.reactions ?? [], ({ count }) => count > 0));

  const closeOnDismiss = (open: boolean) => {
    if (!open) reactions.close();
  };

  const keepOpenForMarkers = (event: PointerEvent) => {
    if (reactions.ownsTarget(event.target)) event.preventDefault();
  };
</script>

<Popover.Root open={reactions.open} onOpenChange={closeOnDismiss}>
  <Popover.Content
    customAnchor={reactions.markerAnchor}
    side="top"
    sideOffset={6}
    collisionPadding={8}
    onOpenAutoFocus={(event) => event.preventDefault()}
    onInteractOutside={keepOpenForMarkers}
    aria-label={m.text_reactions_drawer_title()}
    class={CARD_CLASS}
  >
    <ul
      class="flex min-w-0 flex-col gap-1.5 px-1.5 py-0.5"
      data-testid="connect-viewer-text-reactions"
    >
      {#each rows as reaction (reaction.emoji)}
        <li class="flex min-w-0 items-center gap-2.5">
          <span class="-m-[3px] flex shrink-0">
            <ViewerReactionChip {reaction} />
          </span>
          <span class="min-w-0 truncate text-[13px] leading-5 text-muted-foreground">
            {reactionNamesSummary(reaction)}
          </span>
        </li>
      {/each}
    </ul>
  </Popover.Content>
</Popover.Root>
