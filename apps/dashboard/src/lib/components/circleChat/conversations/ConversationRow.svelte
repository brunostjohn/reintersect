<script module lang="ts">
  const TITLE_CLASS =
    "min-w-0 text-[13px] leading-5 [overflow-wrap:anywhere] line-clamp-2 @[30rem]/conversation-row:line-clamp-1";

  const TIME_CLASS = "text-end text-[11px] tabular-nums sm:text-[11px]";

  const MENU_BUTTON_CLASS =
    "relative z-10 col-[4/5] row-[1/-1] -ml-1.5 flex size-7 shrink-0 self-center rounded-full text-muted-foreground hover:text-foreground max-md:size-9 [@media(pointer:coarse)]:size-9";
</script>

<script lang="ts">
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, cn, DropdownContextMenu, mergeProps, Timestamp } from "@reintersect/ui";
  import { tick } from "svelte";
  import ConversationPeople from "$lib/components/circleChat/board/ConversationPeople.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ConversationTitleInput from "$lib/components/circleChat/corrections/ConversationTitleInput.svelte";
  import {
    MACHINE_TITLE_TONE,
    MachineText,
    SmartLine,
    StatusWhy,
    statusChipLabel,
  } from "$lib/components/circleChat/primitives";
  import { StatusWhyEngagement } from "$lib/components/circleChat/primitives/statusWhyEngagement.svelte";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";
  import ConversationPublicLinkMarker from "$lib/components/publicLinks/ConversationPublicLinkMarker.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import {
    type ConversationMenuRow,
    useConversationListMenu,
  } from "./conversationMenuState.svelte";

  interface Props {
    card: ConversationCard;
    href: string;
    hasDecision: boolean;
    selected?: boolean;
    onopen: (postId: string) => void;
  }

  const { card, href, hasDecision, selected = false, onopen }: Props = $props();

  let rowElement = $state<HTMLElement | null>(null);
  let renaming = $state(false);
  let statusOpen = $state(false);

  const menu = useConversationListMenu();
  const interaction = useChatInteraction();
  const interactive = useRowInteractive(() => rowElement);
  const statusTrigger = () => rowElement?.querySelector<HTMLElement>("[data-status-chip]");
  const engagement = new StatusWhyEngagement({
    open: () => {
      statusOpen = true;
    },
    trigger: statusTrigger,
  });

  const titleWeight = $derived(card.unread ? "font-semibold" : "font-medium");
  const statusLabel = $derived(statusChipLabel(card.status));
  const postId = $derived(card.postId);
  const menuShown = $derived(menu.isOpenFor(postId));
  const timeClass = $derived(cn(TIME_CLASS, card.unread && "font-medium text-foreground"));

  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    onopen(card.postId);
  };

  const openStatus = (event: MouseEvent) => {
    const refocus = event.currentTarget === document.activeElement;

    engagement.engage();
    statusOpen = true;
    if (!refocus) return;

    void tick().then(() => statusTrigger()?.focus());
  };

  const menuRow: ConversationMenuRow = {
    get card() {
      return card;
    },
    get hasDecision() {
      return hasDecision;
    },
    get renaming() {
      return renaming;
    },
    rename: () => {
      renaming = true;
    },
  };

  $effect(() => menu.register(postId, () => menuRow));
</script>

<div
  bind:this={rowElement}
  class="@container/conversation-row px-3 py-px"
  data-conversation-row={card.postId}
>
  <div
    class={cn(
      "relative grid grid-cols-[auto_minmax(0,1fr)_auto_auto] grid-rows-[auto_auto] items-center gap-x-3 gap-y-1 rounded-lg py-2.5 pl-3 pr-1 transition-colors @[30rem]/conversation-row:gap-y-0.5",
      selected ? "bg-muted/60" : "hover:bg-muted/40",
      menuShown && !selected && "bg-muted/40",
    )}
    data-selected={selected || undefined}
  >
    <span class="col-start-1 row-start-1 flex h-5 items-center self-start">
      <StatusIcon phase={card.status.phase} icon={card.status.icon} class="size-3.5" />
    </span>

    {#if renaming}
      <div class="relative z-10 col-[2/3] row-start-1 min-w-0">
        <ConversationTitleInput
          postId={card.postId}
          title={card.title}
          class="text-[13px] font-medium max-md:text-base"
          onclose={() => (renaming = false)}
        />
      </div>
    {:else}
      <a
        {href}
        class="col-[2/3] row-start-1 flex min-w-0 items-start gap-2 rounded-sm after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
        aria-current={selected ? "true" : undefined}
        data-sveltekit-preload-data="off"
        onclick={open}
        {@attach interaction.paneIntent?.attach({ postId })}
      >
        {#if card.titleSource === "machine"}
          <MachineText wrap class={cn(TITLE_CLASS, titleWeight, MACHINE_TITLE_TONE)}>
            {card.title}
          </MachineText>
        {:else}
          <span class={cn(TITLE_CLASS, titleWeight)}>{card.title}</span>
        {/if}
        <ConversationPublicLinkMarker postId={card.postId} class="h-5" />
        {#if card.unread}
          <span class="flex h-5 shrink-0 items-center">
            <span class="size-1.5 rounded-full bg-brand-600 dark:bg-brand-300">
              <span class="sr-only">{m.circle_chat_views_conversations_unread()}</span>
            </span>
          </span>
        {/if}
        <span class="sr-only">{statusLabel}</span>
      </a>
    {/if}

    {#snippet statusButton(triggerProps: Record<string, unknown>)}
      <button
        {...mergeProps(triggerProps, { onpointerleave: engagement.hoverOut })}
        type="button"
        class={cn(
          "relative z-10 col-[3/4] row-start-1 min-w-0 max-w-32 self-start justify-self-end truncate rounded-sm text-xs leading-5 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring @[30rem]/conversation-row:max-w-48 @[30rem]/conversation-row:text-[13px]",
          card.status.setBy.kind === "person"
            ? "text-foreground/80"
            : "text-muted-foreground",
        )}
        data-status-chip=""
        data-phase={card.status.phase}
        data-set-by={card.status.setBy.kind}
      >
        {statusLabel}
      </button>
    {/snippet}

    {#if statusOpen || engagement.engaged}
      <StatusWhy
        bind:open={statusOpen}
        live={interactive.ready}
        label={m.circle_chat_status_why_label()}
        cited={card.status.why}
        status={card.status}
      >
        {#snippet trigger(triggerProps)}
          {@render statusButton(triggerProps)}
        {/snippet}
      </StatusWhy>
    {:else}
      {@render statusButton({
        "aria-haspopup": "dialog",
        "aria-expanded": "false",
        onclick: openStatus,
        onpointerenter: engagement.hoverIn,
        onfocus: engagement.focusIn,
      })}
    {/if}

    <div
      class="relative z-10 col-[2/3] row-start-2 flex min-w-0 @[30rem]/conversation-row:[&_[data-smart-line-text]]:line-clamp-1"
    >
      <SmartLine
        text={card.whereStands}
        why={card.whereStandsWhy}
        size="card"
        pending={card.linePending}
      />
    </div>

    <span
      class="col-[3/4] row-start-2 flex h-4 items-center gap-1.5 self-end justify-self-end text-muted-foreground"
    >
      <ConversationPeople
        people={card.participants}
        label={m.circle_chat_views_conversations_people({ count: card.participants.length })}
      />
      <Timestamp
        size="xs"
        time={card.lastMessageAt}
        format="compact"
        live={interactive.ready}
        class={timeClass}
      />
    </span>

    <DropdownContextMenu.Button>
      {#snippet child({ props: triggerProps })}
        <button
          {...mergeProps({ onclick: () => menu.openFrom(postId) }, triggerProps)}
          type="button"
          aria-label={m.common_a11y_conversation_actions()}
          class={cn(
            buttonVariants({ variant: "ghost", size: "icon" }),
            MENU_BUTTON_CLASS,
            menuShown && "bg-muted text-foreground",
          )}
          data-conversation-row-menu=""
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
            class="lucide-icon lucide lucide-ellipsis size-4"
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
</div>
