<script module lang="ts">
  import { buttonVariants, cn } from "@reintersect/ui";

  const MENU_BUTTON_CLASS = cn(
    buttonVariants({ variant: "ghost", size: "icon" }),
    "relative z-10 -my-1 -mr-1 size-6 shrink-0 rounded-md text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:size-8",
  );
</script>

<script lang="ts">
  import type { BoardItem } from "./boardColumns";
  import { m } from "@reintersect/copy/messages";
  import { DropdownContextMenu, mergeProps, Timestamp } from "@reintersect/ui";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import KindGlyph from "$lib/components/circleChat/primitives/KindGlyph.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import SmartLine from "$lib/components/circleChat/primitives/SmartLine.svelte";
  import StatusChip from "$lib/components/circleChat/primitives/StatusChip.svelte";
  import { MACHINE_TITLE_TONE } from "$lib/components/circleChat/primitives/viewControls";
  import ConversationPublicLinkMarker from "$lib/components/publicLinks/ConversationPublicLinkMarker.svelte";
  import { showsWaitingChip } from "./boardCardEstimate";
  import { useBoardListMenu } from "./boardMenuState.svelte";
  import ConversationPeople from "./ConversationPeople.svelte";

  interface Props {
    item: BoardItem;
    href: string;
  }

  const { item, href }: Props = $props();

  const interaction = useChatInteraction();
  const menu = useBoardListMenu();

  const card = $derived(item.card);
  const postId = $derived(card.postId);
  const waiting = $derived(showsWaitingChip(card.status) ? { ...card.status, label: null } : null);

  const readItem = () => item;

  $effect(() => menu.register(postId, readItem));
</script>

<article
  class="group/card relative flex select-none flex-col gap-1.5 rounded-lg border border-border bg-background p-2.5 shadow-sm transition-[border-color] duration-150 hover:border-foreground/15 dark:bg-muted/70 dark:shadow-none"
  data-board-card={card.postId}
  data-post-id={card.postId}
>
  <div class="flex min-w-0 items-start gap-1.5">
    <span class="flex h-[18px] shrink-0 items-center">
      <KindGlyph kind={card.kind} labelled />
    </span>

    <a
      {href}
      draggable="false"
      data-sveltekit-noscroll
      data-sveltekit-preload-data="off"
      data-sveltekit-keepfocus
      class="min-w-0 flex-1 rounded-sm text-[13px] font-medium leading-[18px] after:absolute after:inset-0 after:rounded-[7px] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
      {@attach interaction.paneIntent?.attach({ postId })}
    >
      {#if card.titleSource === "machine"}
        <MachineText wrap class={MACHINE_TITLE_TONE}>
          <span class="line-clamp-2">{card.title}</span>
        </MachineText>
      {:else}
        <span class="line-clamp-2">{card.title}</span>
      {/if}
    </a>

    <DropdownContextMenu.Button>
      {#snippet child({ props: triggerProps })}
        <button
          {...mergeProps({ onclick: () => menu.openFrom(postId) }, triggerProps)}
          type="button"
          aria-label={m.common_a11y_conversation_actions()}
          class={MENU_BUTTON_CLASS}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="lucide-icon lucide lucide-ellipsis size-3.5"
            aria-hidden="true"
          >
            <circle cx="12" cy="12" r="1"></circle>
            <circle cx="19" cy="12" r="1"></circle>
            <circle cx="5" cy="12" r="1"></circle>
          </svg>
        </button>
      {/snippet}
    </DropdownContextMenu.Button>
  </div>

  {#if card.whereStands || card.linePending}
    <div class={cn("flex min-w-0", card.whereStandsWhy && "relative z-10")}>
      <SmartLine
        text={card.whereStands}
        why={card.whereStandsWhy}
        size="card"
        pending={card.linePending}
      />
    </div>
  {/if}

  <div class="flex min-w-0 items-center gap-2 pt-0.5">
    {#if waiting}
      <StatusChip status={waiting} size="card" class="relative z-10 min-w-0" />
    {/if}
    <ConversationPublicLinkMarker postId={card.postId} />

    <span class="ml-auto flex shrink-0 items-center gap-2">
      <ConversationPeople people={card.participants} />
      <Timestamp
        size="xs"
        time={card.lastMessageAt}
        format="compact"
        live={false}
        class="shrink-0 text-[11px] tabular-nums sm:text-[11px]"
      />
    </span>
  </div>
</article>
