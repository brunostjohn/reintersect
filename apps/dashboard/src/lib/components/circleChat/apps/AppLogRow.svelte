<script module lang="ts">
  const MENU_BUTTON_CLASS =
    "relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:size-9";

  const TEXT_CLASS =
    "flex min-w-0 flex-1 items-start gap-1.5 text-start text-[13px] leading-5 text-foreground/85 after:absolute after:inset-0 after:rounded-md focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring";

  const CLAMPED_CLASS =
    "line-clamp-2 min-w-0 flex-1 break-words @[36rem]/log-row:block @[36rem]/log-row:truncate";

  const WRAPPED_CLASS = "min-w-0 flex-1 whitespace-normal break-words";

  const BODY_CLASS = "relative z-10 pb-2 pt-1";

  const TOPIC_TOOLTIP_DELAY_MS = 700;

  const CONVERSATION_TOPIC_CLASS =
    "inline-flex h-5 min-w-0 max-w-full items-center gap-0.5 rounded-full border border-border/70 pe-1 ps-2 text-[11px] font-medium leading-none text-muted-foreground transition-colors hover:border-border hover:bg-muted/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  const RAIL_CLASS =
    "app-log-topic relative -my-1 hidden self-stretch before:absolute before:inset-y-0 before:start-1 before:w-px before:bg-border @[36rem]/log-row:block";
</script>

<script lang="ts">
  import type { AppLogEvent, AppLogNeighbour } from "./types";
  import ArrowUp from "@lucide/svelte/icons/arrow-up";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import Ellipsis from "@lucide/svelte/icons/ellipsis";
  import { m } from "@reintersect/copy/messages";
  import { MaybeStaticContent, READ_ONLY_COMPACT_CONFIG } from "@reintersect/tiptap-svelte";
  import { REPLY_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
  import { Collapsible, cn, DropdownContextMenu, mergeProps, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import ChatDaySeparator from "$lib/components/circleChat/chat/ChatDaySeparator.svelte";
  import ChatReactions from "$lib/components/circleChat/chat/ChatReactions.svelte";
  import ChatTimestamp from "$lib/components/circleChat/chat/ChatTimestamp.svelte";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { SwitchTag } from "$lib/components/circleChat/primitives";
  import DividerLine from "$lib/components/circleChat/primitives/DividerLine.svelte";
  import { ActorAvatar } from "$lib/components/identity";
  import { useHover, useRowInteractive } from "$lib/hooks";
  import AppLogRowPill from "./AppLogRowPill.svelte";
  import { LOG_ICON_SLOT_CLASS, LOG_ROW_CLASS } from "./appLogGrid";
  import { useAppLogReactions } from "./appLogReactions.svelte";
  import { repeatsLogTime, showsLogTopic, startsLogDay, startsLogRun } from "./appLogRows";
  import { useAppLog } from "./appLogState.svelte";
  import "$lib/components/circleChat/chat/chatFocus.css";

  interface Props {
    event: AppLogEvent;
    previous: AppLogNeighbour;
    newAbove?: boolean;
    now?: number;
  }

  const { event, previous, newAbove = false, now }: Props = $props();

  const interaction = useChatInteraction();
  const { menu, actions, expansion, hoverPill } = useAppLog();
  const reactions = useAppLogReactions(() => event);

  const arrived = untrack(() => actions.claimArrival(event.key, event.createdAt));

  let rowElement = $state<HTMLElement | null>(null);
  let toggled = $state(false);
  let pickerOpen = $state(false);
  let keyboardFocus = $state(false);

  const interactive = useRowInteractive(() => rowElement);
  const hover = useHover(() => interactive.ready);

  const key = $derived(event.key);
  const thread = $derived(event.thread);
  const threadId = $derived(thread.id);
  const hasConversation = $derived(thread.moved);
  const placed = $derived({
    id: event.key,
    appStreamId: event.appStreamId,
    postId: thread.id,
    createdAt: event.createdAt,
  });
  const day = $derived(startsLogDay({ row: placed, previous }));
  const runStart = $derived(startsLogRun({ row: placed, previous }));
  const showTopic = $derived(showsLogTopic({ row: placed, previous }));
  const repeatTime = $derived(!newAbove && repeatsLogTime({ row: placed, previous }));
  const emphasis = $derived(interaction.emphasis(thread.id));
  const dimmed = $derived(emphasis === "focusDimmed");
  const depth = $derived(dimmed ? interaction.depthOf(key) : undefined);
  const returning = $derived(emphasis === "full" ? interaction.returnDepthOf(key) : undefined);
  const focused = $derived(interaction.isFocused(thread.id));
  const menuShown = $derived(menu.isOpenFor(key));
  const expanded = $derived(expansion.isOpen(key));
  const opened = $derived(expanded || expansion.wasOpened(key));
  const wrapped = $derived(expanded && !event.expandable);
  const pillShown = $derived(
    hoverPill.current &&
      interactive.ready &&
      (hover.current || keyboardFocus || pickerOpen || menuShown),
  );
  const reacted = $derived(event.reactions.length > 0);
  const extraShown = $derived(reacted || (opened && event.expandable));
  const collapsible = $derived(!hasConversation || event.expandable);

  $effect(() => menu.register(key, () => event));

  const toggle = (next: boolean) => {
    toggled = true;
    expansion.set(key, next);
  };

  const clearFocusInstead = (pointer: MouseEvent) => {
    if (pointer.button !== 0) return;

    pointer.preventDefault();
    pointer.stopPropagation();
    if (pointer.type === "click") interaction.clearFocus();
  };

  const openThread = (click: MouseEvent) => {
    if (click.metaKey || click.ctrlKey || click.shiftKey || click.button !== 0) return;

    click.preventDefault();
    actions.open(thread.id);
  };

  const enterFocus = (focus: FocusEvent) => {
    keyboardFocus = focus.target instanceof Element && focus.target.matches(":focus-visible");
  };

  const leaveFocus = (focus: FocusEvent) => {
    const next = focus.relatedTarget;

    keyboardFocus = keyboardFocus && next instanceof Node && rowElement?.contains(next) === true;
  };
</script>

{#snippet icon()}
  <span
    class={LOG_ICON_SLOT_CLASS}
    aria-hidden={runStart ? undefined : "true"}
    data-app-log-icon=""
  >
    <ActorAvatar identity={event.identity} sizes="16px" class="size-4 shrink-0" />
  </span>
{/snippet}

{#snippet name()}
  {#if runStart}
    <span class="me-1 font-medium text-foreground" data-app-log-app="">{event.name}</span>
  {/if}
{/snippet}

{#snippet text()}
  <div class="flex min-w-0 items-center gap-2 [grid-area:text]">
    {#if hasConversation}
      <a
        href={actions.openHref(thread.id)}
        class={TEXT_CLASS}
        aria-label={event.text === "" ? thread.title : undefined}
        onclick={openThread}
        data-app-log-text=""
        data-sveltekit-preload-data="off"
        {@attach interaction.paneIntent?.attach({ postId: threadId })}
      >
        {@render icon()}
        <span class={CLAMPED_CLASS}>{@render name()} {event.text}</span>
      </a>
    {:else}
      <Collapsible.Trigger
        class={TEXT_CLASS}
        aria-label={event.text === "" ? thread.title : undefined}
        data-app-log-text=""
        data-app-log-toggle=""
      >
        {@render icon()}
        <span class={wrapped ? WRAPPED_CLASS : CLAMPED_CLASS}> {@render name()} {event.text} </span>
      </Collapsible.Trigger>
    {/if}

    {@render pill()}
  </div>
{/snippet}

{#snippet topic()}
  {#if !showTopic}
    <span class={RAIL_CLASS} aria-hidden="true" data-app-log-rail=""></span>
  {:else if hasConversation}
    <span
      class="app-log-topic relative z-10 flex min-w-0 flex-1 items-center"
      data-app-log-topic="conversation"
    >
      <Tooltip.Root delayDuration={TOPIC_TOOLTIP_DELAY_MS}>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <a
              {...mergeProps(props, { onclick: openThread })}
              href={actions.openHref(thread.id)}
              class={CONVERSATION_TOPIC_CLASS}
              tabindex={-1}
              aria-label={m.circle_chat_label_open({ title: thread.title })}
              data-app-log-open=""
              data-sveltekit-preload-data="off"
              {@attach interaction.paneIntent?.attach({ postId: threadId })}
            >
              <span class="min-w-0 truncate">{thread.title}</span>
              <ChevronRight class="size-3 shrink-0 opacity-70" aria-hidden="true" />
            </a>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content>{m.circle_chat_stream_action_open_conversation()}</Tooltip.Content>
      </Tooltip.Root>
    </span>
  {:else}
    <span
      class="app-log-topic relative z-10 flex min-w-0 flex-1 items-center"
      data-app-log-topic="topic"
    >
      <SwitchTag
        label={{ conversationId: thread.id, title: thread.title }}
        variant="inline"
        pressed={focused}
        tabindex={-1}
        accessibleName={m.circles_apps_log_topic_label({
          title: thread.title,
          count: thread.eventCount,
        })}
        tooltip={m.circles_apps_log_topic_tooltip({
          title: thread.title,
          count: thread.eventCount,
        })}
        class="max-w-full text-[11px] font-normal"
        onselect={() => interaction.toggleFocus(thread.id, "tag")}
        onpreview={(previewing) => interaction.preview(thread.id, previewing)}
      />
    </span>
  {/if}
{/snippet}

{#snippet meta()}
  <span
    class="mt-0.5 flex min-w-0 items-center gap-1.5 text-[11px] leading-4 text-muted-foreground [grid-area:meta] @[36rem]/log-row:contents"
    data-app-log-meta=""
  >
    <span
      class="app-log-time flex shrink-0 items-center"
      data-app-log-time-repeat={repeatTime ? "" : undefined}
    >
      <ChatTimestamp
        time={event.createdAt}
        live={interactive.ready}
        focusable={false}
        class="text-[11px] tabular-nums text-muted-foreground"
      />
    </span>
    {#if showTopic}
      <span class="shrink-0 @[36rem]/log-row:hidden" aria-hidden="true">·</span>
    {/if}
    {@render topic()}
  </span>
{/snippet}

{#snippet expander()}
  {#if event.expandable && hasConversation}
    <Collapsible.Trigger
      class="relative z-10 hidden size-7 items-center justify-center rounded-full text-muted-foreground [grid-area:expand] hover:text-foreground @[36rem]/log-row:flex"
      aria-label={expanded ? m.circles_apps_log_collapse() : m.circles_apps_log_expand()}
      data-app-log-expand=""
    >
      {@render chevron()}
    </Collapsible.Trigger>
  {:else if event.expandable}
    <span
      class="pointer-events-none hidden size-7 items-center justify-center text-muted-foreground [grid-area:expand] @[36rem]/log-row:flex"
      aria-hidden="true"
      data-app-log-expand=""
    >
      {@render chevron()}
    </span>
  {/if}
{/snippet}

{#snippet chevron()}
  <ChevronDown
    class={cn(
      "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
      expanded && "rotate-180",
    )}
    aria-hidden="true"
  />
{/snippet}

{#snippet more()}
  <DropdownContextMenu.Button>
    {#snippet child({ props: triggerProps })}
      <button
        {...mergeProps({ onclick: () => menu.openFrom(key) }, triggerProps)}
        type="button"
        aria-label={m.circles_apps_log_row_actions()}
        class={cn(MENU_BUTTON_CLASS, "[grid-area:menu]", menuShown && "bg-muted text-foreground")}
        data-app-log-row-menu=""
      >
        <Ellipsis class="size-4" aria-hidden="true" />
      </button>
    {/snippet}
  </DropdownContextMenu.Button>
{/snippet}

{#snippet pill()}
  {#if pillShown}
    <div
      class="relative z-20 -my-[3px] hidden shrink-0 @[36rem]/log-row:flex"
      transition:fade={{ duration: prefersReducedMotion.current ? 0 : 150 }}
    >
      <AppLogRowPill
        {event}
        bind:pickerOpen
        onReact={(emoji) => reactions.react(emoji, "reaction_picker")}
      />
    </div>
  {/if}
{/snippet}

{#snippet extra()}
  {#if extraShown}
    <div class="min-w-0" data-app-log-extra="">
      {#if reacted}
        <ChatReactions
          groups={event.reactions}
          onReact={reactions.react}
          onUnreact={reactions.unreact}
          live={interactive.ready}
          class="relative z-10 mt-1"
        />
      {/if}

      {#if event.expandable}
        <Collapsible.Content
          class={cn(
            "overflow-hidden",
            toggled &&
              "data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none",
          )}
        >
          {#if opened}
            <div class={BODY_CLASS} data-app-log-body="">
              <MaybeStaticContent
                content={event.content}
                memoKey={event.memoKey}
                type="posts"
                config={READ_ONLY_COMPACT_CONFIG}
                imageColumn={REPLY_IMAGE_COLUMN}
                class="text-[13px]"
              />
            </div>
          {/if}
        </Collapsible.Content>
      {/if}
    </div>
  {/if}
{/snippet}

{#snippet line()}
  <div
    class={cn(LOG_ROW_CLASS, "hover:bg-muted/40", (menuShown || pickerOpen) && "bg-muted/40")}
    data-app-log-line=""
    data-app-log-grid=""
  >
    {@render text()}
    {@render meta()}
    {@render expander()}
    {@render more()}
    {@render extra()}
  </div>
{/snippet}

<div
  class={cn(
    "relative",
    arrived &&
      "motion-safe:duration-200 motion-safe:ease-out motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-2",
  )}
  data-app-log-entry=""
  data-app-log-arrived={arrived ? "" : undefined}
>
  {#if newAbove}
    <DividerLine gutter={false} ruleClass="bg-foreground/25" data-app-log-new-above="">
      <span class="flex shrink-0 items-center gap-1 font-medium text-foreground" aria-hidden="true">
        <ArrowUp class="size-3" strokeWidth={2.25} />
        {m.common_labels_new_badge()}
      </span>
      <span class="sr-only">{m.circles_apps_log_new_above()}</span>
    </DividerLine>
  {/if}

  {#if day}
    <ChatDaySeparator at={event.createdAt} {now} gutter={false} />
  {/if}

  <div
    bind:this={rowElement}
    {@attach interaction.trackRow}
    {@attach hover.attachment}
    class="@container/log-row group/log-row px-2"
    data-app-log-row={key}
    data-app-log-thread={thread.id}
    data-app-log-moved={thread.moved ? "" : undefined}
    data-app-log-expanded={expanded ? "" : undefined}
    data-app-log-run-start={runStart ? "" : undefined}
    data-chat-row={key}
    data-chat-emphasis={emphasis}
    data-chat-depth={depth?.depth}
    data-chat-side={depth?.side ?? undefined}
    data-chat-return={returning?.depth || undefined}
    data-chat-conversation={thread.id}
    onpointerdowncapture={dimmed ? clearFocusInstead : undefined}
    onclickcapture={dimmed ? clearFocusInstead : undefined}
    onfocusin={enterFocus}
    onfocusout={leaveFocus}
  >
    {#if collapsible}
      <Collapsible.Root open={expanded} onOpenChange={toggle}> {@render line()} </Collapsible.Root>
    {:else}
      {@render line()}
    {/if}
  </div>
</div>
