<script module lang="ts">
  const NAME_LIST = new Intl.ListFormat("en-GB", { style: "short", type: "conjunction" });

  const TITLE_CLASS = "min-w-0 flex-1 text-[13px] leading-5 [overflow-wrap:anywhere]";

  const TIME_CLASS = "text-end text-[11px] tabular-nums";

  const MENU_BUTTON_BASE_CLASS =
    "relative z-10 -ml-1.5 flex size-7 shrink-0 justify-self-end rounded-full text-muted-foreground hover:text-foreground max-md:size-11 [@media(pointer:coarse)]:size-11";
</script>

<script lang="ts">
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import type { ConversationsDisplay } from "./conversationsFilters";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants, cn, DropdownContextMenu, mergeProps, Timestamp } from "@reintersect/ui";
  import ConversationPeople from "$lib/components/circleChat/board/ConversationPeople.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import ConversationTitleInput from "$lib/components/circleChat/corrections/ConversationTitleInput.svelte";
  import {
    MACHINE_TITLE_TONE,
    MachineText,
    SmartLine,
    StatusChip,
    showsStatus,
    statusChipLabel,
  } from "$lib/components/circleChat/primitives";
  import ConversationPublicLinkMarker from "$lib/components/publicLinks/ConversationPublicLinkMarker.svelte";
  import { useRowInteractive } from "$lib/hooks";
  import {
    type ConversationMenuRow,
    useConversationListMenu,
  } from "./conversationMenuState.svelte";

  interface Props {
    card: ConversationCard;
    display?: ConversationsDisplay;
    href: string;
    hasDecision: boolean;
    selected?: boolean;
    onopen: (postId: string) => void;
  }

  const { card, display = "list", href, hasDecision, selected = false, onopen }: Props = $props();

  let rowElement = $state<HTMLElement | null>(null);
  let renaming = $state(false);

  const menu = useConversationListMenu();
  const interaction = useChatInteraction();
  const interactive = useRowInteractive(() => rowElement);

  const titleWeight = $derived(card.unread ? "font-semibold" : "font-medium");
  const statusShown = $derived(showsStatus(card.status));
  const statusLabel = $derived(statusChipLabel(card.status));
  const waitingOnYou = $derived(card.status.waitingOn.some(({ isViewer }) => isViewer));
  const waitingNames = $derived(
    NAME_LIST.format(
      card.status.waitingOn.map(({ isViewer, shortName }) =>
        isViewer ? m.common_labels_you() : shortName,
      ),
    ),
  );
  const postId = $derived(card.postId);
  const menuShown = $derived(menu.isOpenFor(postId));
  const timeClass = $derived(cn(TIME_CLASS, card.unread && "font-medium text-foreground"));
  const table = $derived(display === "table");
  const titleClass = $derived(
    cn(
      TITLE_CLASS,
      titleWeight,
      table ? "truncate" : "line-clamp-1 @[46rem]/conversation-row:line-clamp-1",
    ),
  );
  const menuButtonClass = $derived(
    cn(
      MENU_BUTTON_BASE_CLASS,
      table
        ? "col-[2/3] row-[3/4] self-center @[46rem]/conversation-row:col-[6/7] @[46rem]/conversation-row:row-[1/2]"
        : "col-[3/4] row-[1/2] self-start @[46rem]/conversation-row:col-[3/4] @[46rem]/conversation-row:row-[1/3] @[46rem]/conversation-row:self-center",
    ),
  );

  const open = (event: MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;

    event.preventDefault();
    onopen(card.postId);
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
  class="relative px-3 after:pointer-events-none after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-border/40"
  data-conversation-row={card.postId}
>
  <div
    class={cn(
      table
        ? "grid h-[98px] grid-cols-[minmax(0,1fr)_minmax(0,8rem)] grid-rows-[minmax(1.5rem,1fr)_minmax(1rem,1fr)_2.25rem] py-2 @[46rem]/conversation-row:h-16 @[46rem]/conversation-row:grid-cols-[minmax(0,1fr)_8rem_8rem_4.5rem_6rem_2rem] @[46rem]/conversation-row:grid-rows-1 @[46rem]/conversation-row:py-0"
        : "grid h-[104px] grid-cols-[minmax(0,1fr)_minmax(0,8rem)_2.75rem] grid-rows-[minmax(0,1fr)_2.75rem] py-1 @[46rem]/conversation-row:h-20 @[46rem]/conversation-row:grid-cols-[minmax(0,1fr)_16rem_2rem] @[46rem]/conversation-row:grid-rows-2",
      "relative items-center gap-x-3 rounded-lg pl-3 pr-1 transition-colors",
      selected ? "bg-muted/60" : "hover:bg-muted/40",
      menuShown && !selected && "bg-muted/40",
    )}
    data-selected={selected || undefined}
  >
    {#if renaming}
      <div
        class={cn(
          "relative z-10 min-w-0 @[46rem]/conversation-row:col-[1/2]",
          table
            ? "col-[1/3] row-[1/2]"
            : "col-[1/3] row-[1/2] @[46rem]/conversation-row:row-[1/3]",
        )}
      >
        <ConversationTitleInput
          postId={card.postId}
          title={card.title}
          class="text-[13px] font-medium max-md:text-base"
          onclose={() => (renaming = false)}
        />
      </div>
    {:else}
      <div
        class={cn(
          "flex min-w-0 items-center gap-2 @[46rem]/conversation-row:col-[1/2]",
          table
            ? "col-[1/3] row-[1/2]"
            : "col-[1/3] row-[1/2] @[46rem]/conversation-row:row-[1/3]",
        )}
      >
        <span class={cn("flex min-w-0 flex-1", !table && "flex-col")}>
          <a
            {href}
            class="flex min-w-0 items-center gap-2 rounded-sm after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
            aria-current={selected ? "true" : undefined}
            data-sveltekit-preload-data="off"
            onclick={open}
            {@attach interaction.paneIntent?.attach({ postId })}
          >
            <span class="relative flex min-w-0 flex-1 items-center">
              {#if card.unread}
                <span
                  class="absolute -left-2 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-brand-600 dark:bg-brand-300"
                  data-conversation-unread=""
                >
                  <span class="sr-only">{m.circle_chat_views_conversations_unread()}</span>
                </span>
              {/if}
              {#if card.titleSource === "machine"}
                <MachineText wrap={!table} class={cn(titleClass, MACHINE_TITLE_TONE)}>
                  {card.title}
                </MachineText>
              {:else}
                <span class={titleClass}>{card.title}</span>
              {/if}
            </span>
            <ConversationPublicLinkMarker postId={card.postId} class="h-5" />
            {#if statusShown}
              <span class="sr-only">{statusLabel}</span>
            {/if}
          </a>
          {#if !table && card.whereStands}
            <span class="flex min-w-0">
              <span
                class={cn(
                  "min-w-0 [&_[data-smart-line-text]]:line-clamp-2 @[46rem]/conversation-row:[&_[data-smart-line-text]]:line-clamp-1",
                  card.whereStandsWhy && "relative z-10",
                )}
                data-conversation-row-description=""
              >
                <SmartLine
                  text={card.whereStands}
                  why={card.whereStandsWhy}
                  pending={card.linePending}
                  size="card"
                />
              </span>
            </span>
          {/if}
        </span>
      </div>
    {/if}

    <StatusChip
      status={card.status}
      size="row"
      live={interactive.ready}
      class={cn(
        "relative z-10 min-w-0 max-w-full @[46rem]/conversation-row:col-[2/3] @[46rem]/conversation-row:row-[1/2]",
        table
          ? "col-[1/2] row-[2/3] justify-self-start"
          : "col-[1/2] row-[2/3] justify-self-start max-md:min-h-11 @[46rem]/conversation-row:justify-self-end",
      )}
    />

    {#if table}
      <span
        class={cn(
          "col-[2/3] row-[2/3] min-w-0 max-w-full truncate self-center justify-self-end text-end text-xs @[46rem]/conversation-row:col-[3/4] @[46rem]/conversation-row:row-[1/2] @[46rem]/conversation-row:justify-self-start @[46rem]/conversation-row:text-start",
          waitingOnYou ? "font-medium text-foreground" : "text-muted-foreground",
        )}
        title={waitingNames}
      >
        {waitingNames}
      </span>
    {/if}

    <div
      class={cn(
        "flex min-w-0 items-center justify-end gap-2",
        table
          ? "col-[1/2] row-[3/4] @[46rem]/conversation-row:contents"
          : "col-[2/4] row-[2/3] pr-2 @[46rem]/conversation-row:col-[2/3] @[46rem]/conversation-row:pr-0",
      )}
    >
      <ConversationPeople
        people={card.participants}
        label={m.circle_chat_views_conversations_people({ count: card.participants.length })}
        class={cn(
          "shrink-0 @[46rem]/conversation-row:row-[1/2] @[46rem]/conversation-row:justify-self-center",
          table && "@[46rem]/conversation-row:col-[4/5]",
        )}
      />
      <Timestamp
        size="xs"
        time={card.lastMessageAt}
        format="compact"
        live={interactive.ready}
        class={cn(
          timeClass,
          cn(
            "shrink-0 @[46rem]/conversation-row:row-[1/2] @[46rem]/conversation-row:justify-self-end",
            table && "@[46rem]/conversation-row:col-[5/6]",
          ),
        )}
      />
    </div>

    <DropdownContextMenu.Button>
      {#snippet child({ props: triggerProps })}
        <button
          {...mergeProps({ onclick: () => menu.openFrom(postId) }, triggerProps)}
          type="button"
          aria-label={m.common_a11y_conversation_actions()}
          class={cn(
            buttonVariants({ variant: "ghost", size: "icon" }),
            menuButtonClass,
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
