<script lang="ts">
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { cn, Timestamp } from "@reintersect/ui";
  import ConversationPeople from "$lib/components/circleChat/board/ConversationPeople.svelte";
  import KindGlyph from "./KindGlyph.svelte";
  import MachineText from "./MachineText.svelte";
  import SmartLine from "./SmartLine.svelte";
  import StatusChip from "./StatusChip.svelte";
  import { MACHINE_TITLE_TONE } from "./viewControls";

  interface Props {
    cards: ReadonlyArray<ConversationCard>;
  }

  const { cards }: Props = $props();
</script>

{#snippet title(card: ConversationCard)}
  <a
    href={card.href}
    class="min-w-0 rounded-sm after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={(event) => event.preventDefault()}
  >
    {#if card.titleSource === "machine"}
      <MachineText class={cn("text-[13px] font-medium leading-5", MACHINE_TITLE_TONE)}>
        {card.title}
      </MachineText>
    {:else}
      <span class="block truncate text-[13px] font-medium leading-5">{card.title}</span>
    {/if}
  </a>
{/snippet}

<div class="@container/list flex flex-col" data-sheet-list="">
  {#each cards as card (card.postId)}
    <div
      class="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-0.5 rounded-md px-3 py-2 transition-colors hover:bg-muted/40"
    >
      <span class="flex h-5 items-center">
        <KindGlyph kind={card.kind} labelled />
      </span>

      {@render title(card)}

      <StatusChip
        status={card.status}
        size="row"
        class="relative z-10 max-w-48 justify-self-end"
        labelClass="[@container_list_(max-width:30rem)]:sr-only"
      />

      <span></span>

      <div class="relative z-10 flex min-w-0">
        <SmartLine
          text={card.whereStands}
          why={card.whereStandsWhy}
          size="row"
          class="text-xs leading-4"
        />
      </div>

      <span class="flex items-center justify-self-end gap-2 text-muted-foreground">
        <ConversationPeople
          people={card.participants}
          label={m.circle_chat_views_conversations_people({ count: card.participants.length })}
        />
        <Timestamp
          size="xs"
          time={card.lastMessageAt}
          format="compact"
          live={false}
          class="w-7 text-right text-[11px] tabular-nums sm:text-[11px]"
        />
      </span>
    </div>
  {/each}
</div>
