<script module lang="ts">
  const TABLE_GRID = "h-16 grid-cols-[minmax(0,1fr)_8rem_8rem_4.5rem_6rem_2rem] grid-rows-1 py-0";

  const LIST_GRID =
    "h-[104px] grid-cols-[minmax(0,1fr)_minmax(0,8rem)_2.75rem] grid-rows-[minmax(0,1fr)_2.75rem] py-1";

  const TITLE_CLASS = "min-w-0 flex-1 text-[13px] font-medium leading-5 text-foreground/75";

  const TIME_CLASS = "shrink-0 text-end text-[11px] tabular-nums text-muted-foreground";
</script>

<script lang="ts">
  import type { PersonId, StoryBoardCard } from "$lib/story/types";
  import Icon from "$lib/components/Icon.svelte";
  import FaceStack from "$lib/components/replica/base/FaceStack.svelte";
  import PhaseGlyph from "$lib/components/replica/base/PhaseGlyph.svelte";
  import { CONVERSATIONS, PEOPLE } from "$lib/story/fixtures";
  import { statusLabel, waitingNames } from "./conversations";

  interface Props {
    card: StoryBoardCard;
    compact: boolean;
    viewer: PersonId;
  }

  const { card, compact, viewer }: Props = $props();

  const conversation = $derived(CONVERSATIONS[card.conversation]);
  const people = $derived(card.people.slice(0, 3).map((id) => PEOPLE[id]));
  const names = $derived(waitingNames(card, viewer));
  const waitingOnYou = $derived(card.phase === "waiting" && card.waitingOn === viewer);
</script>

{#snippet status(className: string)}
  <span
    class={[
      "relative z-10 inline-flex min-w-0 max-w-full items-center gap-1.5 justify-self-start whitespace-nowrap rounded-sm text-[13px] leading-5 text-muted-foreground",
      className,
    ]}
    data-status-chip=""
    data-phase={card.phase}
  >
    <PhaseGlyph phase={card.phase} size={14} />
    <span class="min-w-0 truncate">{statusLabel(card, viewer)}</span>
  </span>
{/snippet}

<div
  class="relative px-3 after:pointer-events-none after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-border/40"
  data-conversation-row={card.conversation}
>
  {#if compact}
    <div class={["relative grid items-center gap-x-3 rounded-lg pl-3 pr-1", LIST_GRID]}>
      <div class="col-[1/3] row-[1/2] flex min-w-0 flex-col self-center">
        <span class={["truncate", TITLE_CLASS]}>{conversation.title}</span>
        <span class="line-clamp-2 text-[13px] leading-5 text-muted-foreground"
          >{conversation.whereItStands}</span
        >
      </div>

      <span
        class="col-[3/4] row-[1/2] flex size-11 shrink-0 items-center justify-center self-start justify-self-end rounded-full text-muted-foreground"
      >
        <Icon id="ellipsis" size={16} />
      </span>

      {@render status("col-[1/2] row-[2/3] min-h-11")}

      <div class="col-[2/4] row-[2/3] flex min-w-0 items-center justify-end gap-2 pr-2">
        <FaceStack {people} />
        <p class={TIME_CLASS}>{card.time}</p>
      </div>
    </div>
  {:else}
    <div class={["relative grid items-center gap-x-3 rounded-lg pl-3 pr-1", TABLE_GRID]}>
      <div class="col-[1/2] row-[1/2] flex min-w-0 items-center gap-2">
        <span class={["block max-w-full truncate", TITLE_CLASS]}>{conversation.title}</span>
      </div>

      {@render status("col-[2/3] row-[1/2]")}

      <span
        class={[
          "col-[3/4] row-[1/2] min-w-0 max-w-full truncate self-center justify-self-start text-start text-xs",
          waitingOnYou ? "font-medium text-foreground" : "text-muted-foreground",
        ]}
      >
        {names}
      </span>

      <span class="col-[4/5] row-[1/2] flex shrink-0 items-center justify-self-center">
        <FaceStack {people} />
      </span>
      <p
        class="col-[5/6] row-[1/2] justify-self-end text-end text-xs tabular-nums text-muted-foreground"
      >
        {card.time}
      </p>

      <span
        class="relative z-10 col-[6/7] row-[1/2] -ml-1.5 flex size-7 shrink-0 items-center justify-center self-center justify-self-end rounded-full text-muted-foreground"
      >
        <Icon id="ellipsis" size={16} />
      </span>
    </div>
  {/if}
</div>
