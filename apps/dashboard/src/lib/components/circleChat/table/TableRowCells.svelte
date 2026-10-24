<script module lang="ts">
  const NAME_LIST = new Intl.ListFormat("en-GB", { style: "short", type: "conjunction" });
</script>

<script lang="ts">
  import type { TableItem } from "./tableRows";
  import { m } from "@reintersect/copy/messages";
  import { cn, Timestamp } from "@reintersect/ui";
  import ConversationPeople from "$lib/components/circleChat/board/ConversationPeople.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import StatusChip from "$lib/components/circleChat/primitives/StatusChip.svelte";
  import { phaseLabel, showsStatus } from "$lib/components/circleChat/primitives/statusLabel";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";
  import ConversationPublicLinkMarker from "$lib/components/publicLinks/ConversationPublicLinkMarker.svelte";
  import TableCell from "./TableCell.svelte";

  interface Props {
    item: TableItem;
    href: string;
    showPhase: boolean;
  }

  const { item, href, showPhase }: Props = $props();

  const interaction = useChatInteraction();

  const card = $derived(item.card);
  const postId = $derived(card.postId);
  const waitingOn = $derived(card.status.waitingOn);
  const waitingOnYou = $derived(waitingOn.some(({ isViewer }) => isViewer));
  const waitingNames = $derived(
    waitingOn.length === 0 ? "" : NAME_LIST.format(waitingOn.map(({ shortName }) => shortName)),
  );
</script>

<TableCell column="title">
  <a
    {href}
    draggable="false"
    data-sveltekit-noscroll
    data-sveltekit-preload-data="off"
    data-sveltekit-keepfocus
    {@attach interaction.paneIntent?.attach({ postId })}
    class="min-w-0 rounded-sm text-[13px] font-medium leading-5 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
  >
    {#if card.titleSource === "machine"}
      <MachineText class={MACHINE_TITLE_TONE}>{card.title}</MachineText>
    {:else}
      <span class="block truncate">{card.title}</span>
    {/if}
  </a>
  <ConversationPublicLinkMarker postId={card.postId} class="ml-2" />
</TableCell>

<TableCell column="status">
  <StatusChip status={card.status} size="row" class="relative z-10 max-w-full" />
</TableCell>

{#if showPhase}
  <TableCell column="phase" class="gap-1.5 text-muted-foreground">
    {#if showsStatus(card.status)}
      <PhaseGlyph phase={card.status.phase} />
      <span class="truncate">{phaseLabel(card.status.phase)}</span>
    {/if}
  </TableCell>
{/if}

<TableCell column="waitingOn" class="gap-1.5">
  {#if waitingOn.length > 0}
    <ConversationPeople people={waitingOn} max={2} />
    <span
      class={cn(
        "min-w-0 truncate",
        waitingOnYou ? "font-medium text-foreground" : "text-muted-foreground",
      )}
    >
      {waitingNames}
    </span>
  {/if}
</TableCell>

<TableCell column="people" class="justify-end">
  <ConversationPeople people={card.participants} />
</TableCell>

<TableCell column="messages" class="justify-end tabular-nums text-muted-foreground">
  {card.messageCount}
</TableCell>

<TableCell column="lastActivity">
  <Timestamp
    size="xs"
    time={card.lastMessageAt}
    format="compact"
    live={false}
    class="shrink-0 text-xs tabular-nums sm:text-xs"
  />
</TableCell>

<TableCell column="decision" class="gap-1.5 text-muted-foreground">
  {#if item.decisionTitle !== null}
    <PhaseGlyph phase="decided" />
    <span class="truncate">{item.decisionTitle}</span>
  {:else if item.hasDecision}
    <span role="img" aria-label={m.circle_chat_views_table_decision()} class="flex">
      <PhaseGlyph phase="decided" />
    </span>
  {/if}
</TableCell>
