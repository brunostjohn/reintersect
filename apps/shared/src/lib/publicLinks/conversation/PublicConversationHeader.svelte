<script lang="ts">
  import type { PublicChatCardWire } from "./statusText";
  import { m } from "@reintersect/copy/messages";
  import PublicFaceLine from "./PublicFaceLine.svelte";
  import PublicStatusChip from "./PublicStatusChip.svelte";
  import { shownWhereStands, showsStatus } from "./statusText";

  interface Props {
    card: PublicChatCardWire;
    showMessageCount: boolean;
  }

  const { card, showMessageCount }: Props = $props();

  const statusShown = $derived(showsStatus(card.status));
  const stands = $derived(shownWhereStands(card));
  const countShown = $derived(showMessageCount && card.messageCount > 0);
  const metaShown = $derived(statusShown || card.people.length > 0 || countShown);
</script>

<header class="flex min-w-0 flex-col gap-3" data-testid="public-conversation-header">
  <h1 class="min-w-0 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
    {card.title}
  </h1>

  {#if stands}
    <p
      class="max-w-prose text-pretty text-base leading-7 text-foreground/85"
      data-testid="public-conversation-stands"
    >
      <span class="sr-only">{m.public_links_viewer_stands_label()}:</span>
      {stands}
    </p>
  {/if}

  {#if metaShown}
    <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] leading-5">
      {#if statusShown}
        <PublicStatusChip status={card.status} />
      {/if}
      {#if card.people.length > 0}
        <PublicFaceLine people={card.people} />
      {/if}
      {#if countShown}
        <span class="text-muted-foreground">
          {m.common_counts_messages({ count: card.messageCount })}
        </span>
      {/if}
    </div>
  {/if}
</header>
