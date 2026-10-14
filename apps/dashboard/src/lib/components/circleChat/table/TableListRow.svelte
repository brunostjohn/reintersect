<script lang="ts">
  import type { TableItem } from "./tableRows";
  import { m } from "@reintersect/copy/messages";
  import { Timestamp } from "@reintersect/ui";
  import ConversationPeople from "$lib/components/circleChat/board/ConversationPeople.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import StatusChip from "$lib/components/circleChat/primitives/StatusChip.svelte";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";

  interface Props {
    item: TableItem;
    href: string;
  }

  const { item, href }: Props = $props();

  const interaction = useChatInteraction();

  const card = $derived(item.card);
  const postId = $derived(card.postId);
  const decisionTitle = $derived(item.decisionTitle);
</script>

<div
  class="relative grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 rounded-md px-2.5 py-2.5 transition-colors active:bg-muted/50"
  data-table-list-row=""
>
  <a
    {href}
    draggable="false"
    data-sveltekit-noscroll
    data-sveltekit-preload-data="off"
    data-sveltekit-keepfocus
    class="col-start-1 row-start-1 min-w-0 rounded-sm text-[13px] font-medium leading-5 after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
    {@attach interaction.paneIntent?.attach({ postId })}
  >
    {#if card.titleSource === "machine"}
      <MachineText wrap class={MACHINE_TITLE_TONE}>
        <span class="line-clamp-2 [overflow-wrap:anywhere]">{card.title}</span>
      </MachineText>
    {:else}
      <span class="line-clamp-2 [overflow-wrap:anywhere]">{card.title}</span>
    {/if}
  </a>

  <span class="col-start-2 row-start-1 flex h-5 min-w-0 max-w-36 items-center justify-self-end">
    <StatusChip status={card.status} size="line" class="relative z-10 min-w-0" />
  </span>

  {#if card.whereStands || decisionTitle !== null}
    <div class="col-start-1 row-start-2 flex min-w-0 flex-col gap-1">
      {#if card.whereStands}
        <MachineText wrap class="text-xs leading-4">
          <span class="line-clamp-2">{card.whereStands}</span>
        </MachineText>
      {/if}

      {#if decisionTitle !== null}
        <span class="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
          <PhaseGlyph phase="decided" />
          <span class="sr-only">{m.circle_chat_views_table_decision()}:</span>
          <span class="truncate">{decisionTitle}</span>
        </span>
      {/if}
    </div>
  {/if}

  <span
    class="col-start-2 row-start-2 flex h-4 items-center gap-2 self-end justify-self-end"
    data-table-list-meta=""
  >
    <ConversationPeople people={card.participants} />
    <Timestamp
      size="xs"
      time={card.lastMessageAt}
      format="compact"
      live={false}
      class="text-right text-[11px] tabular-nums sm:text-[11px]"
    />
  </span>
</div>
