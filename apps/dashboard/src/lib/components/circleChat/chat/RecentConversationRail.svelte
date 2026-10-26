<script lang="ts">
  import type { ConversationCard } from "$lib/components/circleChat/types";
  import RotateCw from "@lucide/svelte/icons/rotate-cw";
  import { m } from "@reintersect/copy/messages";
  import { cn, HoverCard, Timestamp } from "@reintersect/ui";
  import { flip } from "svelte/animate";
  import { cubicInOut, cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";
  import ConversationPeople from "$lib/components/circleChat/board/ConversationPeople.svelte";
  import { PHASE_TONES } from "$lib/components/circleChat/primitives/phases";
  import { statusChipLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import StatusIcon from "$lib/components/circleChat/settings/StatusIcon.svelte";

  interface Props {
    cards: readonly ConversationCard[];
    selectedId?: string;
    state?: "loading" | "error" | "empty" | "ready";
    onopen: (postId: string) => void;
    onretry?: () => void;
  }

  const { cards, selectedId, state: queryState = "ready", onopen, onretry }: Props = $props();

  let pointerPosition = $state<number | null>(null);
  let held = $state<readonly string[] | null>(null);
  let activeId = $state<string | null>(null);
  let hovered = $state(false);
  let focused = $state(false);
  const expanded = $derived(hovered || focused || cards.some((card) => card.postId === activeId));
  const shown = $derived(
    held === null || !expanded
      ? cards
      : held.flatMap((id) => cards.filter((card) => card.postId === id)),
  );

  const hold = () => {
    if (cards.length > 0 && (!expanded || held === null)) held = cards.map((card) => card.postId);
  };

  const release = () => {
    if (!expanded) held = null;
  };

  const closePreview = (event: PointerEvent | FocusEvent) => {
    const target = event.relatedTarget;
    if (
      target instanceof Element &&
      target.closest("[data-recent-conversation-rail], [data-recent-conversation-surface]")
    )
      return;

    activeId = null;
    release();
  };

  const trackPointer = (event: PointerEvent & { currentTarget: EventTarget & HTMLElement }) => {
    const first = event.currentTarget.querySelector("[data-recent-conversation]");
    const rect = first?.getBoundingClientRect();
    if (!rect || rect.height === 0) return;

    pointerPosition = (event.clientY - rect.top) / rect.height - 0.5;
  };

  const open = (event: MouseEvent, postId: string) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0)
      return;

    event.preventDefault();
    onopen(postId);
  };
</script>

{#if queryState !== "empty" && (shown.length > 0 || queryState !== "ready")}
  <nav
    class="ml-2 flex w-10 flex-col items-start py-2"
    aria-label={m.circle_chat_views_conversations_list_label()}
    data-recent-conversation-rail=""
    data-expanded={expanded}
    onpointerenter={(event) => { hold(); hovered = true; trackPointer(event); }}
    onpointermove={trackPointer}
    onpointerleave={(event) => { hovered = false; closePreview(event); release(); }}
    onfocusin={(event) => {
      hold();
      focused = event.target instanceof HTMLElement && event.target.matches(":focus-visible");
    }}
    onfocusout={(event) => {
      if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return;
      focused = false;
      closePreview(event);
      release();
    }}
  >
    {#if queryState === "loading" && shown.length === 0}
      <span class="sr-only" role="status">{m.circle_chat_views_table_loading()}</span>
      {#each [0, 1, 2, 3] as index (index)}
        <span class="flex h-3 w-10 items-center pr-2" aria-hidden="true">
          <span class="h-0.5 w-1.5 bg-muted-foreground/20"></span>
        </span>
      {/each}
    {:else if queryState === "error" && shown.length === 0}
      <button
        type="button"
        onclick={onretry}
        aria-label={m.common_actions_retry()}
        title={m.circle_chat_views_conversations_load_failed()}
        class="flex size-10 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <RotateCw class="size-3" />
      </button>
    {:else}
      {#each shown as card, index (card.postId)}
        <div
          in:fly={{ y: 12, duration: prefersReducedMotion.current ? 0 : 180, easing: cubicOut }}
          animate:flip={{ duration: prefersReducedMotion.current ? 0 : 180, easing: cubicInOut }}
        >
          <HoverCard.Root
            open={activeId === card.postId}
            openDelay={0}
            closeDelay={0}
            onOpenChange={(opened) => {
          if (!opened && activeId === card.postId) activeId = null;
          release();
        }}
          >
            <HoverCard.Trigger>
              {#snippet child({ props })}
                <a
                  {...{ ...props, role: undefined }}
                  href={card.href}
                  class="group flex h-3 w-10 items-center pr-2 outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label={`${card.title}, ${statusChipLabel(card.status)}`}
                  aria-current={selectedId === card.postId ? "true" : undefined}
                  data-recent-conversation={card.postId}
                  {@attach () => () => { if (activeId === card.postId) activeId = null; }}
                  onpointerenter={() => { activeId = card.postId; }}
                  onfocusin={() => { pointerPosition = index; activeId = card.postId; }}
                  onclick={(event) => open(event, card.postId)}
                >
                  <span
                    style:width={`${(hovered || focused) && pointerPosition !== null ? 6 + 22 * Math.exp(-((index - pointerPosition) ** 2) / 3) : 6}px`}
                    class={cn(
                    "block h-0.5 w-1.5 bg-current opacity-60 group-hover:opacity-100 group-focus-visible:opacity-100",
                    PHASE_TONES[card.status.phase],

                    (selectedId === card.postId || activeId === card.postId) && "opacity-100",

                  )}
                  ></span>
                </a>
              {/snippet}
            </HoverCard.Trigger>
            <HoverCard.Content
              side="right"
              align="center"
              sideOffset={0}
              data-recent-conversation-surface=""
              onpointerleave={closePreview}
              onfocusout={closePreview}
              style="animation: none;"
              class="mt-0 w-[328px] max-w-[calc(100vw-5rem)] border-0 bg-transparent p-0 pl-2 shadow-none"
            >
              <a
                href={card.href}
                onclick={(event) => open(event, card.postId)}
                class="block rounded-2xl border border-border/60 bg-popover p-3 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={card.title}
                data-recent-conversation-preview={card.postId}
              >
                <p class="line-clamp-2 text-sm font-medium leading-5">{card.title}</p>
                {#if card.whereStands}
                  <p class="mt-2 line-clamp-3 text-sm leading-5 text-muted-foreground">
                    {card.whereStands}
                  </p>
                {/if}
                <div class="mt-2 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                  <StatusIcon phase={card.status.phase} icon={card.status.icon} class="size-3" />
                  <span class="truncate">{statusChipLabel(card.status)}</span>
                  <span class="ml-auto shrink-0"
                    ><Timestamp time={card.lastMessageAt} format="compact" size="xs" /></span
                  >
                </div>
                <div
                  class="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground"
                >
                  <ConversationPeople people={card.participants} />
                  <span>{m.common_counts_messages({ count: card.messageCount })}</span>
                </div>
              </a>
            </HoverCard.Content>
          </HoverCard.Root>
        </div>
      {/each}
    {/if}
  </nav>
{/if}
